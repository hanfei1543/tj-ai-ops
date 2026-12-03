// Windows GR Worker 核心测试：七步状态机 / 重复与 SHA 阻断 / PAD 未就绪不 claim / Save Intent 顺序 /
// 保存超时转 needs_review / readBack 失败转 needs_review / 处理中断重试 / 正式路径 allowReal。
import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorker, validateEnvelope, reconcileDraft, verifyClaimReceipt, verifyResultReceipt, verifyReadBackEvidence, verifyGrCommitReceipt, GR_COMMIT_OUTCOME, WorkerError } from '../scripts/windows/gr-worker/worker-core.mjs'
import { createLedger } from '../scripts/windows/gr-worker/ledger.mjs'
import { buildTaskPayload, TASK_ID, EVENT_ID } from './helpers/gr-task-fixture.mjs'

function makeEnvelope(overrides = {}) {
  const { payload, payloadSha256 } = buildTaskPayload(overrides)
  return {
    schema: 'tj.gr.dispatch.v1',
    mode: 'mock',
    dispatched_at: '2026-11-16T00:00:00Z',
    task: {
      task_id: TASK_ID,
      request_id: `gr:${TASK_ID}`,
      receipt_event_id: payload.approved_event_snapshot.id,
      po_header_id: payload.task.po_header_id,
      payload_sha256: payloadSha256,
      status: 'ready',
      payload,
    },
  }
}

/** 从 scope.lines 构造一个「未保存录入」草稿镜像（与实际录入一致） */
function draftFromPayload(payload, mutate) {
  const lines = (payload.scope?.lines ?? []).map((l) => ({
    line_id: l.line_id,
    item_code: l.item_code,
    uom: l.uom,
    unit_price: l.unit_price,
    qty: l.accepted_qty,
    sources: (l.sources ?? []).map((s) => ({ po_line_id: s.po_line_id, accepted_qty: s.accepted_qty })),
  }))
  return { draft_id: 'draft-1', lines: mutate ? mutate(lines) : lines }
}

// 与 DB 契约一致的回执构造器（claim 成功 = 裸 task 对象；result 成功 = { task, rejected:false }）
const DEFAULT_SHA = buildTaskPayload().payloadSha256
function claimReceipt(taskId = TASK_ID, sha = DEFAULT_SHA, extra = {}) {
  return { id: taskId, receipt_event_id: EVENT_ID, payload_sha256: sha, status: 'claimed', ...extra }
}
function resultReceipt(args, extra = {}) {
  const statusMap = { save_attempted: 'save_attempted', saved: 'saved_unverified', verified: 'verified' }
  const status = statusMap[args.event_type] ?? 'needs_review'
  return {
    task: {
      id: args.task_id,
      receipt_event_id: args.receipt_event_id,
      payload_sha256: args.payload_sha256,
      status,
      ...(extra.task ?? {}),
    },
    event_status: status,
    mismatches: extra.mismatches ?? [],
    replayed: false,
    rejected: false,
  }
}

function makeMocks({ ready = true, rpc, pad } = {}) {
  const calls = { claim: [], result: [], saveEntry: [], commitSave: [], readBack: [] }
  const defaultRpc = {
    claim: async (taskId) => { calls.claim.push(taskId); return claimReceipt(taskId) },
    result: async (args) => { calls.result.push(args); return resultReceipt(args) },
  }
  const defaultPad = {
    isReady: () => ready,
    isBotpLoggedIn: async () => true,
    isConnected: () => true,
    saveEntry: async (payload) => { calls.saveEntry.push(1); return draftFromPayload(payload) },
    commitSave: async () => { calls.commitSave.push(1); return { saved: true, irs_grn_no: 'GRN-MOCK-1', saved_at: '2026-11-13T02:00:00Z' } },
    readBack: async () => { calls.readBack.push(1); return { bridge_ok: true, irs_grn_no: 'GRN-MOCK-1' } },
  }
  const ledger = createLedger({})
  const ledgerCalls = []
  const wrappedLedger = {
    get: (id) => ledger.get(id),
    record: (e) => { ledgerCalls.push(e); return ledger.record(e) },
  }
  const worker = createWorker({ rpc: rpc || defaultRpc, pad: pad || defaultPad, ledger: wrappedLedger, log: { log() {}, error() {} } })
  return { calls, worker, ledger, ledgerCalls }
}

test('validateEnvelope：schema 非 dispatch.v1 拒绝', () => {
  const env = makeEnvelope()
  env.schema = 'tj.gr.dispatch.v2'
  assert.throws(() => validateEnvelope(env), (e) => e.code === 'GR_WORKER_SCHEMA')
})

test('validateEnvelope：mode=real 默认拒绝（真实出队未授权）', () => {
  const env = makeEnvelope({ task: { mock_only: false } })
  env.mode = 'real'
  assert.throws(() => validateEnvelope(env), (e) => e.code === 'GR_WORKER_MODE')
})

test('validateEnvelope：mode=real + allowReal=true 放行（mock_only=false 正式路径）', () => {
  const env = makeEnvelope({ task: { mock_only: false } })
  env.mode = 'real'
  const item = validateEnvelope(env, 0, { allowReal: true })
  assert.equal(item.task_id, TASK_ID)
})

test('validateEnvelope：mode=real 但 mock_only=true → 拒绝（矛盾）', () => {
  const env = makeEnvelope()
  env.mode = 'real'
  assert.throws(() => validateEnvelope(env, 0, { allowReal: true }), (e) => e.code === 'GR_WORKER_MOCK')
})

test('validateEnvelope：environment 非 preview 拒绝', () => {
  const env = makeEnvelope({ task: { environment: 'production' } })
  assert.throws(() => validateEnvelope(env), (e) => e.code === 'GR_WORKER_ENV')
})

test('validateEnvelope：payload_sha256 不符拒绝', () => {
  const env = makeEnvelope()
  env.task.payload_sha256 = '0'.repeat(64)
  assert.throws(() => validateEnvelope(env), (e) => e.code === 'GR_WORKER_HASH_MISMATCH')
})

test('七步顺序：delivery→claim→draft→save_intent→commit→saved→verified（收到≠入库≠核对）', async () => {
  const { worker, calls, ledgerCalls } = makeMocks({ ready: true })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'verified')
  assert.equal(r.terminal, true)
  assert.equal(calls.claim.length, 1)
  // 实际 Save 一次、回查一次；result 顺序严格 save_attempted → saved → verified
  assert.equal(calls.saveEntry.length, 1)
  assert.equal(calls.commitSave.length, 1)
  assert.equal(calls.readBack.length, 1)
  assert.deepEqual(calls.result.map((a) => a.event_type), ['save_attempted', 'saved', 'verified'])
  // 账本七阶段齐全（received → claimed → draft_entered → save_attempted → committed → saved_unverified → verified）
  assert.deepEqual(
    ledgerCalls.map((e) => e.status),
    ['received', 'claimed', 'draft_entered', 'save_attempted', 'committed', 'saved_unverified', 'verified'],
  )
})

test('PAD 未就绪：不 claim、不 save、不 result，账本记 waiting_pad（非终态）', async () => {
  const { worker, calls, ledgerCalls } = makeMocks({ ready: false })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'waiting_pad')
  assert.equal(r.terminal, false)
  assert.equal(calls.claim.length, 0)
  assert.equal(calls.result.length, 0)
  assert.equal(calls.saveEntry.length, 0)
  assert.equal(calls.commitSave.length, 0)
  assert.deepEqual(ledgerCalls.map((e) => e.status), ['received', 'waiting_pad'])
})

test('PAD 已配置但未就绪（isConnected=true / isReady=false）：仍不 claim', async () => {
  const { worker, calls } = makeMocks({ ready: false })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'waiting_pad')
  assert.equal(calls.claim.length, 0)
})

test('PAD 未就绪连续扫描两次：两次都是 waiting_pad，绝不当 Done/duplicate', async () => {
  const { worker, calls } = makeMocks({ ready: false })
  const r1 = await worker.processTask(makeEnvelope())
  const r2 = await worker.processTask(makeEnvelope())
  assert.equal(r1.status, 'waiting_pad')
  assert.equal(r1.terminal, false)
  assert.equal(r2.status, 'waiting_pad') // 第二次仍是 waiting_pad，不是 duplicate_skipped
  assert.equal(r2.terminal, false)
  assert.equal(calls.claim.length, 0) // 两次都没 claim
})

test('重复阻断：同 task_id 同 SHA 已终态 → duplicate_skipped，不重复 claim', async () => {
  const { worker, calls } = makeMocks({ ready: true })
  await worker.processTask(makeEnvelope()) // verified 终态
  const r = await worker.processTask(makeEnvelope()) // 同 SHA 再来
  assert.equal(r.status, 'duplicate_skipped')
  assert.equal(r.terminal, true)
  assert.equal(calls.claim.length, 1) // 只 claim 一次
})

test('不同 SHA 冲突：同 task_id 换 SHA → sha_conflict 阻断（不当重复跳过）', async () => {
  const { worker, calls } = makeMocks({ ready: true })
  await worker.processTask(makeEnvelope()) // 完整流程，账本记 SHA A
  const env2 = makeEnvelope({ snapshot: { receive_date: '2026-11-14' } }) // 同 task_id，不同 SHA B（内部自洽）
  const r = await worker.processTask(env2)
  assert.equal(r.status, 'sha_conflict')
  assert.equal(r.terminal, true)
  assert.equal(calls.claim.length, 1) // 阻断发生在 claim 之前，不重复处理
})

test('处理中断/重启：账本非终态(claimed) → 重新领取而非当作 Done', async () => {
  const { worker, calls, ledger } = makeMocks({ ready: true })
  const env = makeEnvelope()
  // 模拟上次运行 crash：账本已记 claimed（非终态），但没保存完
  ledger.record({ task_id: TASK_ID, payload_sha256: env.task.payload_sha256, phase: 'claim', status: 'claimed', terminal: false })
  const r = await worker.processTask(env)
  assert.equal(r.status, 'verified') // 重新走完整流程，不是 duplicate_skipped
  assert.equal(calls.claim.length, 1)
})

test('claim 被拒 GR_TASK_LEASED（lease 被占）→ claim_leased 非终态（等 lease 过期重试）', async () => {
  const { worker } = makeMocks({
    rpc: {
      claim: async () => ({ rejected: true, code: 'GR_TASK_LEASED' }),
      result: async () => ({ rejected: false }),
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'claim_leased')
  assert.equal(r.terminal, false)
})

test('claim 被拒 GR_TASK_STALE_REVIEW（已尝试保存）→ needs_review 终态', async () => {
  const { worker } = makeMocks({
    rpc: {
      claim: async () => ({ rejected: true, code: 'GR_TASK_STALE_REVIEW' }),
      result: async () => ({ rejected: false }),
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
})

test('saveEntry（未保存录入）失败 → draft_failed 非终态，不碰 DB（可安全重试）', async () => {
  const calls = { result: [] }
  const { worker } = makeMocks({
    pad: {
      isReady: () => true,
      isBotpLoggedIn: async () => true,
      saveEntry: async () => { throw new Error('PAD draft error') },
      commitSave: async () => ({ saved: true }),
      readBack: async () => ({}),
    },
    rpc: {
      claim: async (taskId) => claimReceipt(taskId),
      result: async (a) => { calls.result.push(a); return resultReceipt(a) },
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'draft_failed')
  assert.equal(r.terminal, false)
  assert.equal(calls.result.length, 0) // 未开始 Save Intent
})

test('完整核对失败（草稿与 scope 不符）→ reconcile_failed 非终态，不 Save Intent', async () => {
  const calls = { result: [] }
  const { worker } = makeMocks({
    pad: {
      isReady: () => true,
      isBotpLoggedIn: async () => true,
      saveEntry: async (p) => draftFromPayload(p, (lines) => lines.map((l) => ({ ...l, qty: '999' }))),
      commitSave: async () => ({ saved: true }),
      readBack: async () => ({}),
    },
    rpc: {
      claim: async (taskId) => claimReceipt(taskId),
      result: async (a) => { calls.result.push(a); return resultReceipt(a) },
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'reconcile_failed')
  assert.equal(r.terminal, false)
  assert.equal(calls.result.some((a) => a.event_type === 'save_attempted'), false)
})

test('reconcileDraft：一致返回 ok，不一致返回具体 mismatches', () => {
  const { payload } = buildTaskPayload()
  const good = draftFromPayload(payload)
  assert.equal(reconcileDraft(payload, good).ok, true)
  const bad = draftFromPayload(payload, (lines) => lines.map((l) => ({ ...l, unit_price: '999' })))
  const res = reconcileDraft(payload, bad)
  assert.equal(res.ok, false)
  assert.ok(res.mismatches.some((m) => m.field === 'unit_price'))
})

test('commitSave 明确失败(saved:false) → needs_review，不回报 saved/verified', async () => {
  const calls = { result: [] }
  const { worker } = makeMocks({
    pad: {
      isReady: () => true,
      isBotpLoggedIn: async () => true,
      saveEntry: async (p) => draftFromPayload(p),
      commitSave: async () => ({ saved: false, error: 'IRS 拒绝：单据已存在' }),
      readBack: async () => ({}),
    },
    rpc: {
      claim: async (taskId) => claimReceipt(taskId),
      result: async (a) => { calls.result.push(a); return resultReceipt(a) },
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.deepEqual(calls.result.map((a) => a.event_type), ['save_attempted', 'needs_review'])
})

test('commitSave 超时/断线（抛错）→ needs_review，绝不重试', async () => {
  const calls = { result: [] }
  const { worker } = makeMocks({
    pad: {
      isReady: () => true,
      isBotpLoggedIn: async () => true,
      saveEntry: async (p) => draftFromPayload(p),
      commitSave: async () => { throw new Error('PAD 保存超时，结果不明') },
      readBack: async () => ({}),
    },
    rpc: {
      claim: async (taskId) => claimReceipt(taskId),
      result: async (a) => { calls.result.push(a); return resultReceipt(a) },
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.deepEqual(calls.result.map((a) => a.event_type), ['save_attempted', 'needs_review'])
})

test('readBack 失败 → needs_review（非 Failed），绝不伪造 verified', async () => {
  const calls = { result: [] }
  const { worker } = makeMocks({
    pad: {
      isReady: () => true,
      isBotpLoggedIn: async () => true,
      saveEntry: async (p) => draftFromPayload(p),
      commitSave: async () => ({ saved: true }),
      readBack: async () => { throw new Error('PAD_NOT_CONNECTED: readBack 未实现') },
    },
    rpc: {
      claim: async (taskId) => claimReceipt(taskId),
      result: async (a) => { calls.result.push(a); return resultReceipt(a) },
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.deepEqual(calls.result.map((a) => a.event_type), ['save_attempted', 'saved', 'needs_review'])
  assert.equal(calls.result.some((a) => a.event_type === 'verified'), false)
})

test('verified 被服务端拒绝（证据比对不通过）→ needs_review', async () => {
  const { worker } = makeMocks({
    rpc: {
      claim: async (taskId) => claimReceipt(taskId),
      result: async (a) => a.event_type === 'verified'
        ? { rejected: true, code: 'GR_EVIDENCE_MISMATCH', mismatches: [{ field: 'irs_grn_no' }] }
        : resultReceipt(a),
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(r.code, 'GR_EVIDENCE_MISMATCH')
})

test('save_attempted RPC 超时 → needs_review（不确定意图是否已持久化，不冒进保存）', async () => {
  const { worker } = makeMocks({
    rpc: {
      claim: async (taskId) => claimReceipt(taskId),
      result: async (a) => {
        if (a.event_type === 'save_attempted') throw new WorkerError('GR_RPC_TIMEOUT', 'save_attempted 超时')
        return resultReceipt(a)
      },
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
})

// ===================== Stage28C：RPC 回执验证（null/空/身份串位/SHA/阶段状态/回查完整性 必须 fail-closed） =====================
// 目标：HTTP 200 不等于业务成功；Claim/save_attempted/saved/verified 返回 null/空/身份或 SHA 或阶段状态不符时，
// 绝不继续执行后续保存或 verified。

function readyPad(track) {
  return {
    isReady: () => true,
    isBotpLoggedIn: async () => true,
    isConnected: () => true,
    saveEntry: async (p) => draftFromPayload(p),
    commitSave: async () => { track.commit = (track.commit || 0) + 1; return { saved: true, irs_grn_no: 'GRN-MOCK-1' } },
    readBack: async () => { track.readback = (track.readback || 0) + 1; return { bridge_ok: true, irs_grn_no: 'GRN-MOCK-1' } },
  }
}

test('claim 返回 null → claim_rpc_error 非终态，不 save 不 result', async () => {
  const track = {}
  const events = []
  const { worker } = makeMocks({
    rpc: {
      claim: async () => null,
      result: async (a) => { events.push(a.event_type); return resultReceipt(a) },
    },
    pad: readyPad(track),
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'claim_rpc_error')
  assert.equal(r.terminal, false)
  assert.equal(track.commit, undefined) // 未进入实际保存
  assert.equal(track.readback, undefined)
  assert.equal(events.length, 0) // 未做任何 result 回报
})

test('claim 返回空对象 {} → claim_rejected 终态（回执缺身份）', async () => {
  const track = {}
  const { worker } = makeMocks({
    rpc: { claim: async () => ({}), result: async (a) => resultReceipt(a) },
    pad: readyPad(track),
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'claim_rejected')
  assert.equal(r.terminal, true)
  assert.equal(track.commit, undefined)
})

test('claim 回执 task_id 串位 → claim_rejected 终态', async () => {
  const { worker } = makeMocks({
    rpc: { claim: async () => claimReceipt('b5000000-0000-4000-8000-000000000009'), result: async (a) => resultReceipt(a) },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'claim_rejected')
  assert.equal(r.terminal, true)
  assert.equal(r.code, 'GR_RPC_TASK_MISMATCH')
})

test('claim 回执 receipt_event_id 串位 → claim_rejected 终态', async () => {
  const { worker } = makeMocks({
    rpc: { claim: async () => claimReceipt(TASK_ID, DEFAULT_SHA, { receipt_event_id: 'b3000000-0000-4000-8000-000000000009' }), result: async (a) => resultReceipt(a) },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'claim_rejected')
  assert.equal(r.terminal, true)
  assert.equal(r.code, 'GR_RPC_EVENT_MISMATCH')
})

test('claim 回执 payload_sha256 不符 → claim_rejected 终态', async () => {
  const { worker } = makeMocks({
    rpc: { claim: async () => claimReceipt(TASK_ID, 'f'.repeat(64)), result: async (a) => resultReceipt(a) },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'claim_rejected')
  assert.equal(r.terminal, true)
  assert.equal(r.code, 'GR_RPC_SHA_MISMATCH')
})

test('claim 回执阶段状态非 claimed → claim_rejected 终态', async () => {
  const { worker } = makeMocks({
    rpc: { claim: async () => claimReceipt(TASK_ID, DEFAULT_SHA, { status: 'ready' }), result: async (a) => resultReceipt(a) },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'claim_rejected')
  assert.equal(r.terminal, true)
  assert.equal(r.code, 'GR_RPC_STATE_MISMATCH')
})

test('save_attempted 返回 null → needs_review，不 commit 不 saved 不 verified', async () => {
  const track = {}
  const events = []
  const { worker } = makeMocks({
    rpc: {
      claim: async (taskId) => claimReceipt(taskId),
      result: async (a) => {
        events.push(a.event_type)
        if (a.event_type === 'save_attempted') return null
        return resultReceipt(a)
      },
    },
    pad: readyPad(track),
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(track.commit, undefined) // 未进入实际保存
  assert.equal(track.readback, undefined)
  assert.equal(events.includes('saved'), false)
  assert.equal(events.includes('verified'), false)
})

test('save_attempted 返回缺 task 对象（rejected:false 但无 task）→ needs_review', async () => {
  const track = {}
  const { worker } = makeMocks({
    rpc: {
      claim: async (taskId) => claimReceipt(taskId),
      result: async (a) => (a.event_type === 'save_attempted' ? { rejected: false } : resultReceipt(a)),
    },
    pad: readyPad(track),
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(track.commit, undefined)
})

test('save_attempted 返回 rejected 缺省（undefined）→ needs_review（缺明确业务接受）', async () => {
  const track = {}
  const { worker } = makeMocks({
    rpc: {
      claim: async (taskId) => claimReceipt(taskId),
      result: async (a) => (a.event_type === 'save_attempted' ? { task: resultReceipt(a).task } : resultReceipt(a)),
    },
    pad: readyPad(track),
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(track.commit, undefined)
})

test('saved 返回 null → needs_review，不 verified', async () => {
  const track = {}
  const events = []
  const { worker } = makeMocks({
    rpc: {
      claim: async (taskId) => claimReceipt(taskId),
      result: async (a) => {
        events.push(a.event_type)
        if (a.event_type === 'saved') return null
        return resultReceipt(a)
      },
    },
    pad: readyPad(track),
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(track.commit, 1) // 已实际保存一次（不可逆），但状态回报失败
  assert.equal(track.readback, undefined) // 未进入独立回查
  assert.equal(events.includes('verified'), false)
})

test('saved 回执 payload_sha256 不符 → needs_review', async () => {
  const { worker } = makeMocks({
    rpc: {
      claim: async (taskId) => claimReceipt(taskId),
      result: async (a) => (a.event_type === 'saved' ? resultReceipt(a, { task: { payload_sha256: 'f'.repeat(64) } }) : resultReceipt(a)),
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
})

test('verified 返回 null → needs_review，绝不标 verified', async () => {
  const track = {}
  const { worker, ledgerCalls } = makeMocks({
    rpc: {
      claim: async (taskId) => claimReceipt(taskId),
      result: async (a) => (a.event_type === 'verified' ? null : resultReceipt(a)),
    },
    pad: readyPad(track),
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(ledgerCalls.some((e) => e.status === 'verified'), false)
})

test('verified 回执阶段状态非 verified → needs_review', async () => {
  const { worker, ledgerCalls } = makeMocks({
    rpc: {
      claim: async (taskId) => claimReceipt(taskId),
      result: async (a) => (a.event_type === 'verified' ? resultReceipt(a, { task: { status: 'saved_unverified' } }) : resultReceipt(a)),
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(ledgerCalls.some((e) => e.status === 'verified'), false)
})

test('readBack 返回 null → needs_review，绝不标 verified', async () => {
  const { worker, ledgerCalls } = makeMocks({
    pad: {
      isReady: () => true,
      isBotpLoggedIn: async () => true,
      saveEntry: async (p) => draftFromPayload(p),
      commitSave: async () => ({ saved: true }),
      readBack: async () => null,
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(ledgerCalls.some((e) => e.status === 'verified'), false)
})

test('readBack bridge_ok 非 true → needs_review，绝不标 verified', async () => {
  const { worker, ledgerCalls } = makeMocks({
    pad: {
      isReady: () => true,
      isBotpLoggedIn: async () => true,
      saveEntry: async (p) => draftFromPayload(p),
      commitSave: async () => ({ saved: true }),
      readBack: async () => ({ bridge_ok: 'yes', irs_grn_no: 'GRN-MOCK-1' }),
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(ledgerCalls.some((e) => e.status === 'verified'), false)
})

test('readBack 缺 GRN 号与证据来源 → needs_review，绝不标 verified', async () => {
  const { worker, ledgerCalls } = makeMocks({
    pad: {
      isReady: () => true,
      isBotpLoggedIn: async () => true,
      saveEntry: async (p) => draftFromPayload(p),
      commitSave: async () => ({ saved: true }),
      readBack: async () => ({ bridge_ok: true }),
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(ledgerCalls.some((e) => e.status === 'verified'), false)
})

// —— 三个校验函数的直接单元断言 ——
function makeItem() {
  return validateEnvelope(makeEnvelope())
}

test('verifyClaimReceipt：合法回执通过，返回 rejected=false', () => {
  const item = makeItem()
  assert.deepEqual(verifyClaimReceipt(claimReceipt(TASK_ID, item.payload_sha256), item), { rejected: false })
})

test('verifyResultReceipt：合法回执通过，返回 rejected=false', () => {
  const item = makeItem()
  const res = resultReceipt({ event_type: 'verified', task_id: item.task_id, receipt_event_id: item.receipt_event_id, payload_sha256: item.payload_sha256 })
  assert.deepEqual(verifyResultReceipt(res, item, 'verified'), { rejected: false })
})

test('verifyResultReceipt：拒绝回执透传 code/mismatches', () => {
  const item = makeItem()
  const r = verifyResultReceipt({ rejected: true, code: 'GR_EVIDENCE_MISMATCH', mismatches: [{ field: 'irs_grn_no' }] }, item, 'verified')
  assert.deepEqual(r, { rejected: true, code: 'GR_EVIDENCE_MISMATCH', mismatches: [{ field: 'irs_grn_no' }] })
})

test('verifyResultReceipt：阶段状态不符抛 GR_RPC_STATE_MISMATCH', () => {
  const item = makeItem()
  const res = resultReceipt({ event_type: 'verified', task_id: item.task_id, receipt_event_id: item.receipt_event_id, payload_sha256: item.payload_sha256 })
  res.task.status = 'saved_unverified'
  assert.throws(() => verifyResultReceipt(res, item, 'verified'), (e) => e.code === 'GR_RPC_STATE_MISMATCH')
})

test('verifyReadBackEvidence：合法证据通过', () => {
  assert.equal(verifyReadBackEvidence({ bridge_ok: true, irs_grn_no: 'GRN-1' }).irs_grn_no, 'GRN-1')
  assert.equal(verifyReadBackEvidence({ bridge_ok: true, source: 'screenshot.png' }).source, 'screenshot.png')
})

test('verifyReadBackEvidence：null / bridge_ok 非 true / 缺证据 均抛错', () => {
  assert.throws(() => verifyReadBackEvidence(null), (e) => e.code === 'GR_READBACK_EMPTY')
  assert.throws(() => verifyReadBackEvidence({ bridge_ok: false, irs_grn_no: 'GRN-1' }), (e) => e.code === 'GR_READBACK_BRIDGE')
  assert.throws(() => verifyReadBackEvidence({ bridge_ok: true }), (e) => e.code === 'GR_READBACK_EVIDENCE')
})

// ===================== Stage30：GR commit 回执校验（helper outcome='submitted_unverified' 契约） =====================
// 目标：helper 的 commitSave 成功回执是 {outcome:'submitted_unverified', confirmation_clicked:true, irs_po_no,
// supplier_code, payload_sha256}（无 saved 字段），worker 必须据此放行进入 readBack；任何串单/串事件/缺确认
// 一律 needs_review（fail-closed）。saved===true 是 helper 明确拒绝的假证，绝不放行。

/** 按 helper 契约构造 GR commit 提交回执（身份取自真实 payload，与 makeItem 一致） */
function grCommitReceipt(payload, overrides = {}) {
  return {
    outcome: 'submitted_unverified',
    confirmation_clicked: true,
    verification: 'SUBMITTED_UNVERIFIED',
    irs_po_no: payload.mapping.irs_po_no,
    supplier_code: payload.approved_event_snapshot.supplier_code,
    payload_sha256: payload.approved_event_snapshot.payload_sha256,
    ...overrides,
  }
}

test('verifyGrCommitReceipt：helper 提交回执通过，返回 submitted_unverified', () => {
  const item = makeItem()
  const { payload } = buildTaskPayload()
  assert.deepEqual(verifyGrCommitReceipt(grCommitReceipt(payload), item), { outcome: 'submitted_unverified' })
})

test('verifyGrCommitReceipt：旧 {saved:true}（无身份）→ outcome=saved 兼容路径', () => {
  const item = makeItem()
  assert.deepEqual(verifyGrCommitReceipt({ saved: true }, item), { outcome: 'saved' })
})

test('verifyGrCommitReceipt：saved:true 与 outcome 自相矛盾 → 拒绝', () => {
  const item = makeItem()
  assert.throws(() => verifyGrCommitReceipt({ saved: true, outcome: 'submitted_unverified' }, item), (e) => e.code === 'GR_COMMIT_RECEIPT_INVALID')
})

test('verifyGrCommitReceipt：irs_po_no 串单 → GR_COMMIT_RECEIPT_IDENTITY', () => {
  const item = makeItem()
  const { payload } = buildTaskPayload()
  assert.throws(
    () => verifyGrCommitReceipt(grCommitReceipt(payload, { irs_po_no: 'OTHER-PO' }), item),
    (e) => e.code === 'GR_COMMIT_RECEIPT_IDENTITY',
  )
})

test('verifyGrCommitReceipt：supplier_code 串单 → GR_COMMIT_RECEIPT_IDENTITY', () => {
  const item = makeItem()
  const { payload } = buildTaskPayload()
  assert.throws(
    () => verifyGrCommitReceipt(grCommitReceipt(payload, { supplier_code: 'OTHER/SUP' }), item),
    (e) => e.code === 'GR_COMMIT_RECEIPT_IDENTITY',
  )
})

test('verifyGrCommitReceipt：payload_sha256 串事件 → GR_COMMIT_RECEIPT_IDENTITY', () => {
  const item = makeItem()
  const { payload } = buildTaskPayload()
  assert.throws(
    () => verifyGrCommitReceipt(grCommitReceipt(payload, { payload_sha256: 'f'.repeat(64) }), item),
    (e) => e.code === 'GR_COMMIT_RECEIPT_IDENTITY',
  )
})

test('verifyGrCommitReceipt：confirmation_clicked 缺/非 true → GR_COMMIT_RECEIPT_UNCONFIRMED', () => {
  const item = makeItem()
  const { payload } = buildTaskPayload()
  assert.throws(
    () => verifyGrCommitReceipt(grCommitReceipt(payload, { confirmation_clicked: false }), item),
    (e) => e.code === 'GR_COMMIT_RECEIPT_UNCONFIRMED',
  )
  assert.throws(
    () => verifyGrCommitReceipt(grCommitReceipt(payload, { confirmation_clicked: undefined }), item),
    (e) => e.code === 'GR_COMMIT_RECEIPT_UNCONFIRMED',
  )
})

test('verifyGrCommitReceipt：缺 outcome → GR_COMMIT_RECEIPT_INVALID（旧 saved:false 点击证据不提升）', () => {
  const item = makeItem()
  assert.throws(
    () => verifyGrCommitReceipt({ saved: false, confirm_clicked: true }, item),
    (e) => e.code === 'GR_COMMIT_RECEIPT_INVALID',
  )
})

test('commitSave 返回 helper 提交回执(submitted_unverified+身份) → 完整走 verified，账本记 submitted_unverified', async () => {
  const { payload } = buildTaskPayload()
  const calls = { result: [] }
  const { worker, ledgerCalls } = makeMocks({
    pad: {
      isReady: () => true,
      isBotpLoggedIn: async () => true,
      saveEntry: async (p) => draftFromPayload(p),
      commitSave: async () => grCommitReceipt(payload),
      readBack: async () => ({ bridge_ok: true, irs_grn_no: 'GRN-MOCK-1' }),
    },
    rpc: {
      claim: async (taskId) => claimReceipt(taskId),
      result: async (a) => { calls.result.push(a); return resultReceipt(a) },
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'verified')
  assert.equal(r.terminal, true)
  // commit 阶段账本记 submitted_unverified（不是 committed），随后 saved_unverified → verified
  assert.ok(ledgerCalls.some((e) => e.phase === 'commit' && e.status === 'submitted_unverified'))
  assert.deepEqual(calls.result.map((a) => a.event_type), ['save_attempted', 'saved', 'verified'])
})

test('commitSave 返回串单回执(irs_po_no 不符) → needs_review，不回报 saved/verified', async () => {
  const { payload } = buildTaskPayload()
  const calls = { result: [] }
  const { worker, ledgerCalls } = makeMocks({
    pad: {
      isReady: () => true,
      isBotpLoggedIn: async () => true,
      saveEntry: async (p) => draftFromPayload(p),
      commitSave: async () => grCommitReceipt(payload, { irs_po_no: 'OTHER-PO' }),
      readBack: async () => ({ bridge_ok: true, irs_grn_no: 'GRN-MOCK-1' }),
    },
    rpc: {
      claim: async (taskId) => claimReceipt(taskId),
      result: async (a) => { calls.result.push(a); return resultReceipt(a) },
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(r.code, 'GR_COMMIT_RECEIPT_IDENTITY')
  assert.deepEqual(calls.result.map((a) => a.event_type), ['save_attempted', 'needs_review'])
  assert.ok(ledgerCalls.some((e) => e.phase === 'commit' && e.status === 'needs_review'))
})

// ===================== 新：IRS 登录账户检测（非 BOTP 不领取，不干扰店员） =====================
test('IRS 账户检测：isBotpLoggedIn=false → waiting_account，不 claim 不碰界面', async () => {
  const { worker, calls, ledgerCalls } = makeMocks({
    pad: {
      isReady: () => true,
      isBotpLoggedIn: async () => false,
      saveEntry: async (p) => draftFromPayload(p),
      commitSave: async () => ({ saved: true }),
      readBack: async () => ({}),
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'waiting_account')
  assert.equal(r.terminal, false)
  assert.equal(calls.claim.length, 0)
  assert.equal(calls.saveEntry.length, 0)
  assert.deepEqual(ledgerCalls.map((e) => e.status), ['received', 'waiting_account'])
})

test('IRS 账户检测：读账户抛错（桥不可达）→ waiting_account（fail-closed，不 claim）', async () => {
  const { worker, calls, ledgerCalls } = makeMocks({
    pad: {
      isReady: () => true,
      isBotpLoggedIn: async () => { throw new Error('bridge unreachable') },
      saveEntry: async (p) => draftFromPayload(p),
      commitSave: async () => ({ saved: true }),
      readBack: async () => ({}),
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'waiting_account')
  assert.equal(r.terminal, false)
  assert.equal(r.reason, 'irs_user_read_failed')
  assert.equal(calls.claim.length, 0)
  assert.deepEqual(ledgerCalls.map((e) => e.status), ['received', 'waiting_account'])
})

test('IRS 账户检测：pad 缺 isBotpLoggedIn（强制模式）→ waiting_account（no_account_check_capability）', async () => {
  const { worker, calls } = makeMocks({
    pad: {
      isReady: () => true,
      // 刻意不提供 isBotpLoggedIn
      saveEntry: async (p) => draftFromPayload(p),
      commitSave: async () => ({ saved: true }),
      readBack: async () => ({}),
    },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'waiting_account')
  assert.equal(r.terminal, false)
  assert.equal(r.reason, 'no_account_check_capability')
  assert.equal(calls.claim.length, 0)
})

test('IRS 账户检测：requireBotpAccount=false 跳过检测，正常走 verified', async () => {
  const calls = { claim: [] }
  const ledger = createLedger({})
  const worker = createWorker({
    rpc: {
      claim: async (taskId) => { calls.claim.push(taskId); return claimReceipt(taskId) },
      result: async (a) => resultReceipt(a),
    },
    pad: {
      isReady: () => true,
      saveEntry: async (p) => draftFromPayload(p),
      commitSave: async () => ({ saved: true }),
      readBack: async () => ({ bridge_ok: true, irs_grn_no: 'GRN-MOCK-1' }),
    },
    ledger,
    requireBotpAccount: false,
    log: { log() {}, error() {} },
  })
  const r = await worker.processTask(makeEnvelope())
  assert.equal(r.status, 'verified')
  assert.equal(calls.claim.length, 1)
})
