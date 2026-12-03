// 统一 Worker 的 PO 分支（本地队列 XLSX → PAD 录入/Save → SQL 回查 → Website PO ACK）。
// 与 GR 的 receipt_event/task_result 完全分离：这里没有 GR task_id / receipt_event_id。
// 本文件只测 PO 纯逻辑与离线集成，不触网、不碰真实 DB/IRS。
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  validatePoItem,
  poQueueDoneEventId,
  buildPoAckPayload,
  buildPoMappingAckPayload,
  createPoWorker,
  verifyPoReadBackEvidence,
  isPoRealAuthorized,
} from '../scripts/windows/gr-worker/po-worker-core.mjs'

const sha256 = (s) => createHash('sha256').update(s).digest('hex')

/** 由真实 PO_Lines 7 列推导出的本地队列条目（reader 负责从 XLSX 生成同一形状） */
function buildItem(overrides = {}) {
  return {
    schema: 'tj.po.queue.xlsx.v1',
    po_id: 'PO-123456',
    file_name: 'PO-123456.xlsx',
    xlsx_sha256: 'a'.repeat(64),
    supplier_code: '4000/C17',
    supplier_name: 'AMJ',
    lines: [
      { line_no: 1, item_code: '1010001000002', description: 'desc2', uom: 'UNIT', qty: '1', unit_price: '19.76' },
      { line_no: 2, item_code: '1010001000004', description: 'desc4', uom: 'UNIT', qty: '3', unit_price: '12.60' },
    ],
    ...overrides,
  }
}

test('validatePoItem：合法条目归一化（sha 小写、qty/price 保留十进制字符串）', () => {
  const item = buildItem({ xlsx_sha256: 'A'.repeat(64) })
  const v = validatePoItem(item)
  assert.equal(v.po_id, 'PO-123456')
  assert.equal(v.xlsx_sha256, 'a'.repeat(64))
  assert.equal(v.task_id, 'po:PO-123456')
  assert.equal(v.lines.length, 2)
  assert.equal(v.lines[0].qty, '1')
  assert.equal(v.lines[1].unit_price, '12.60')
})

test('validatePoItem：单号格式非法 / 受保护历史单 / 空行 / 非十进制数量 全部拒绝', () => {
  assert.throws(() => validatePoItem(buildItem({ po_id: 'PO26000778' })), (e) => e.code === 'PO_WORKER_PO_ID')
  assert.throws(() => validatePoItem(buildItem({ po_id: 'PO-000011' })), (e) => e.code === 'PO_WORKER_PROTECTED')
  assert.throws(() => validatePoItem(buildItem({ po_id: 'PO-000028' })), (e) => e.code === 'PO_WORKER_PROTECTED')
  assert.throws(() => validatePoItem(buildItem({ lines: [] })), (e) => e.code === 'PO_WORKER_LINES')
  assert.throws(
    () => validatePoItem(buildItem({ lines: [{ line_no: 1, item_code: 'X', uom: 'UNIT', qty: '1e2', unit_price: '1' }] })),
    (e) => e.code === 'PO_WORKER_LINE',
  )
  assert.throws(
    () => validatePoItem(buildItem({ lines: [{ line_no: 1, item_code: 'X', uom: 'UNIT', qty: '1', unit_price: null }] })),
    (e) => e.code === 'PO_WORKER_LINE',
  )
  assert.throws(() => validatePoItem(buildItem({ schema: 'tj.gr.v1' })), (e) => e.code === 'PO_WORKER_INVALID')
})

// Stage25 契约自检向量：event_id = 'tj.po.queue.done.v1.' + sha256('TJ_QUEUE_DONE_V1|po|SHA_UPPER|irs')
test('poQueueDoneEventId：与 Stage25 Windows ACK 自检向量逐字节一致', () => {
  const id = poQueueDoneEventId(
    'PO-988881',
    'C3A294DE29B3C6C6F11D7D4A87A8663567F871205BA99A60CFFA908CCF03BF21',
    'PO99999999',
  )
  assert.equal(id, 'tj.po.queue.done.v1.15ad370294b59d4fa8ea47b6f85210ae9d40d4b6c71e8d0a272da5cdfc0ea2a5')
})

test('buildPoAckPayload：字段与 Stage23 outbox schema 一致，source_sha256 为大写文件哈希', () => {
  const item = buildItem({ xlsx_sha256: 'C3a294de29b3c6c6f11d7d4a87a8663567f871205ba99a60cffa908ccf03bf21' })
  const ack = buildPoAckPayload(item, { irsPoNo: 'PO26000778' })
  assert.equal(ack.schema, 'TJ_WINDOWS_PO_QUEUE_DONE_ACK_V1')
  assert.equal(ack.po_id, 'PO-123456')
  assert.equal(ack.business_po_id, 'PO-123456')
  assert.equal(ack.source_sha256, 'C3A294DE29B3C6C6F11D7D4A87A8663567F871205BA99A60CFFA908CCF03BF21')
  assert.equal(ack.queue_done_sha256, ack.source_sha256)
  assert.equal(ack.queue_done_ack, true)
  assert.equal(ack.queue_folder, 'Done')
  assert.equal(ack.ledger_state, 'SAVED_VERIFIED_QUEUE_DONE')
  assert.equal(ack.verification, 'MANUAL_POSTSAVE_VERIFIED')
  assert.equal(ack.irs_po_number, 'PO26000778')
  assert.match(ack.event_id, /^tj\.po\.queue\.done\.v1\.[0-9a-f]{64}$/)
  assert.throws(() => buildPoAckPayload(item, { irsPoNo: 'X' }), (e) => e.code === 'PO_WORKER_ACK_IRS')
})

test('buildPoMappingAckPayload：写回 tj_gr_po_mappings 的证据负载（po_id/irs_po_no/evidence 契约）', () => {
  const item = buildItem()
  const p = buildPoMappingAckPayload(item, { irsPoNo: 'PO26000778' })
  assert.equal(p.po_id, 'PO-123456')
  assert.equal(p.irs_po_no, 'PO26000778')
  assert.equal(p.evidence.checked_by, 'tj-worker-sql-readback')
  assert.equal(p.evidence.source, 'post_readback_po')
  assert.equal(p.evidence.po_ref, 'PO-123456')
  assert.equal(p.evidence.xlsx_sha256, item.xlsx_sha256)
  assert.ok(!Number.isNaN(Date.parse(p.evidence.checked_at)), 'checked_at 必须是有效时间')
  assert.throws(() => buildPoMappingAckPayload(item, { irsPoNo: 'X' }), (e) => e.code === 'PO_WORKER_MAPPING_IRS')
})

// —— 切片 C：草稿逐行核对（录入 ≠ 已保存；不一致绝不进入 Save Intent）——
test('reconcilePoDraft：完全一致（价格按十进制等价 12.60 == 12.6）通过', async () => {
  const { reconcilePoDraft } = await import('../scripts/windows/gr-worker/po-worker-core.mjs')
  const item = buildItem()
  const draft = {
    po_id: 'PO-123456',
    supplier_code: '4000/C17',
    lines: item.lines.map((l) => ({ ...l, unit_price: l.unit_price === '12.60' ? '12.6' : l.unit_price })),
  }
  assert.deepEqual(reconcilePoDraft(item, draft), { ok: true, mismatches: [] })
})

test('reconcilePoDraft：行数/数量/单价/编码/supplier 任一不符 → 具体 mismatches', async () => {
  const { reconcilePoDraft } = await import('../scripts/windows/gr-worker/po-worker-core.mjs')
  const item = buildItem()
  const base = { po_id: 'PO-123456', supplier_code: '4000/C17', lines: item.lines.map((l) => ({ ...l })) }
  const badQty = structuredClone(base); badQty.lines[0].qty = '999'
  const r1 = reconcilePoDraft(item, badQty)
  assert.equal(r1.ok, false)
  assert.ok(r1.mismatches.some((m) => m.line_no === 1 && m.field === 'qty'))

  const badCode = structuredClone(base); badCode.lines[1].item_code = 'OTHER'
  assert.ok(reconcilePoDraft(item, badCode).mismatches.some((m) => m.field === 'item_code'))

  const badSupplier = structuredClone(base); badSupplier.supplier_code = '9999/X'
  assert.ok(reconcilePoDraft(item, badSupplier).mismatches.some((m) => m.field === 'supplier_code'))

  const short = structuredClone(base); short.lines.pop()
  assert.equal(reconcilePoDraft(item, short).mismatches[0].field, 'line_count')
})

// —— 切片 D：独立回查证据（缺行绝不回退期望输入，禁止据此 ACK）——
function evidence(overrides = {}) {
  return {
    bridge_ok: true,
    po_ref: 'PO-123456',
    irs_po_no: 'PO26000778',
    supplier_code: '4000/C17',
    doc_nos: ['PO26000778'],
    lines: [
      { item_code: '1010001000002', uom: 'UNIT', qty: '1', unit_price: '19.76', doc_no: 'PO26000778', po_ref: 'PO-123456', acct_code: '4000/C17' },
      { item_code: '1010001000004', uom: 'UNIT', qty: '3', unit_price: '12.60', doc_no: 'PO26000778', po_ref: 'PO-123456', acct_code: '4000/C17' },
    ],
    ...overrides,
  }
}

test('verifyPoReadBackEvidence：齐全且逐行一致通过', async () => {
  const { verifyPoReadBackEvidence } = await import('../scripts/windows/gr-worker/po-worker-core.mjs')
  const r = verifyPoReadBackEvidence(evidence(), buildItem())
  assert.equal(r.irs_po_no, 'PO26000778')
})

test('verifyPoReadBackEvidence：缺行/多行/数量或单价不符 → 拒绝（不回退期望值）', async () => {
  const { verifyPoReadBackEvidence } = await import('../scripts/windows/gr-worker/po-worker-core.mjs')
  const item = buildItem()
  const missing = evidence({ lines: [evidence().lines[0]] })
  assert.throws(() => verifyPoReadBackEvidence(missing, item), (e) => e.code === 'PO_READBACK_LINES')
  const extra = evidence({ lines: [...evidence().lines, { item_code: 'EXTRA', uom: 'UNIT', qty: '1', unit_price: '1', doc_no: 'PO26000778', po_ref: 'PO-123456', acct_code: '4000/C17' }] })
  assert.throws(() => verifyPoReadBackEvidence(extra, item), (e) => e.code === 'PO_READBACK_LINES')
  const wrongQty = evidence(); wrongQty.lines[1].qty = '2'
  assert.throws(() => verifyPoReadBackEvidence(wrongQty, item), (e) => e.code === 'PO_READBACK_LINES')
  const nullQty = evidence(); nullQty.lines[1] = { item_code: '1010001000004', uom: 'UNIT', qty: null, unit_price: '12.60', doc_no: 'PO26000778', po_ref: 'PO-123456', acct_code: '4000/C17' }
  assert.throws(() => verifyPoReadBackEvidence(nullQty, item), (e) => e.code === 'PO_READBACK_LINES')
})

test('verifyPoReadBackEvidence：重复 item_code 按多重集匹配（不按编码取第一条）', async () => {
  const { verifyPoReadBackEvidence } = await import('../scripts/windows/gr-worker/po-worker-core.mjs')
  const item = buildItem({
    lines: [
      { line_no: 1, item_code: 'SAME', description: 'a', uom: 'UNIT', qty: '1', unit_price: '5' },
      { line_no: 2, item_code: 'SAME', description: 'b', uom: 'UNIT', qty: '2', unit_price: '5' },
    ],
  })
  const ok = evidence({
    lines: [
      { item_code: 'SAME', uom: 'UNIT', qty: '1', unit_price: '5', doc_no: 'PO26000778', po_ref: 'PO-123456', acct_code: '4000/C17' },
      { item_code: 'SAME', uom: 'UNIT', qty: '2', unit_price: '5', doc_no: 'PO26000778', po_ref: 'PO-123456', acct_code: '4000/C17' },
    ],
  })
  assert.equal(verifyPoReadBackEvidence(ok, item).irs_po_no, 'PO26000778')
  const dup = evidence({
    lines: [
      { item_code: 'SAME', uom: 'UNIT', qty: '1', unit_price: '5', doc_no: 'PO26000778', po_ref: 'PO-123456', acct_code: '4000/C17' },
      { item_code: 'SAME', uom: 'UNIT', qty: '1', unit_price: '5', doc_no: 'PO26000778', po_ref: 'PO-123456', acct_code: '4000/C17' },
    ],
  })
  assert.throws(() => verifyPoReadBackEvidence(dup, item), (e) => e.code === 'PO_READBACK_LINES')
})

test('verifyPoReadBackEvidence：bridge_ok 非 boolean true / 单号非唯一 / po_ref / supplier 不符 → 拒绝', async () => {
  const { verifyPoReadBackEvidence } = await import('../scripts/windows/gr-worker/po-worker-core.mjs')
  const item = buildItem()
  assert.throws(() => verifyPoReadBackEvidence(evidence({ bridge_ok: 'true' }), item), (e) => e.code === 'PO_READBACK_BRIDGE')
  assert.throws(() => verifyPoReadBackEvidence(evidence({ irs_po_no: '' }), item), (e) => e.code === 'PO_READBACK_DOC')
  assert.throws(() => verifyPoReadBackEvidence(evidence({ doc_nos: ['PO26000778', 'PO26000779'] }), item), (e) => e.code === 'PO_READBACK_DOC')
  assert.throws(() => verifyPoReadBackEvidence(evidence({ po_ref: 'PO-999999' }), item), (e) => e.code === 'PO_READBACK_PO_REF')
  assert.throws(() => verifyPoReadBackEvidence(evidence({ supplier_code: '9999/X' }), item), (e) => e.code === 'PO_READBACK_SUPPLIER')
})

// —— 切片 E：Website ACK 回执逐项校验（HTTP 200 不等于业务成功）——
function ackOk(overrides = {}) {
  return {
    accepted: true, replayed: false, rejected: false, state: 'accepted', code: null,
    receipt_id: 'r-1', po_id: 'PO-123456', irs_po_number: 'PO26000778',
    ...overrides,
  }
}
const ACK_PAYLOAD = { irs_po_number: 'PO26000778' }

test('verifyPoAckReceipt：accepted / replayed(accepted) 都算已验证，返回 replayed 标志', async () => {
  const { verifyPoAckReceipt } = await import('../scripts/windows/gr-worker/po-worker-core.mjs')
  assert.deepEqual(verifyPoAckReceipt(ackOk(), buildItem(), ACK_PAYLOAD), { rejected: false, replayed: false })
  assert.deepEqual(
    verifyPoAckReceipt(ackOk({ accepted: false, replayed: true, code: 'PO_ACK_REPLAY' }), buildItem(), ACK_PAYLOAD),
    { rejected: false, replayed: true },
  )
})

test('verifyPoAckReceipt：业务拒绝透传 code（HTTP 200 + rejected:true）', async () => {
  const { verifyPoAckReceipt } = await import('../scripts/windows/gr-worker/po-worker-core.mjs')
  const r = verifyPoAckReceipt(
    ackOk({ accepted: false, rejected: true, state: 'needs_review', code: 'PO_ACK_SHA_MISMATCH' }),
    buildItem(),
    ACK_PAYLOAD,
  )
  assert.deepEqual(r, { rejected: true, code: 'PO_ACK_SHA_MISMATCH', state: 'needs_review' })
})

test('verifyPoAckReceipt：空回执 / rejected 缺失 / accepted+replayed 同时为真 / 状态非 accepted → 抛错（fail-closed）', async () => {
  const { verifyPoAckReceipt } = await import('../scripts/windows/gr-worker/po-worker-core.mjs')
  assert.throws(() => verifyPoAckReceipt(null, buildItem(), ACK_PAYLOAD), (e) => e.code === 'PO_ACK_EMPTY')
  assert.throws(() => verifyPoAckReceipt({ accepted: true, state: 'accepted' }, buildItem(), ACK_PAYLOAD), (e) => e.code === 'PO_ACK_EMPTY')
  assert.throws(
    () => verifyPoAckReceipt(ackOk({ replayed: true }), buildItem(), ACK_PAYLOAD),
    (e) => e.code === 'PO_ACK_AMBIGUOUS',
  )
  assert.throws(
    () => verifyPoAckReceipt(ackOk({ state: 'needs_review' }), buildItem(), ACK_PAYLOAD),
    (e) => e.code === 'PO_ACK_STATE',
  )
})

test('verifyPoAckReceipt：响应身份（po_id / IRS 号）不符 → 抛 PO_ACK_IDENTITY；PostgREST 数组必须恰好 1 条', async () => {
  const { verifyPoAckReceipt } = await import('../scripts/windows/gr-worker/po-worker-core.mjs')
  assert.throws(
    () => verifyPoAckReceipt(ackOk({ po_id: 'PO-999999' }), buildItem(), ACK_PAYLOAD),
    (e) => e.code === 'PO_ACK_IDENTITY',
  )
  assert.throws(
    () => verifyPoAckReceipt(ackOk({ irs_po_number: 'PO26000000' }), buildItem(), ACK_PAYLOAD),
    (e) => e.code === 'PO_ACK_IDENTITY',
  )
  assert.deepEqual(verifyPoAckReceipt([ackOk()], buildItem(), ACK_PAYLOAD), { rejected: false, replayed: false })
  assert.throws(() => verifyPoAckReceipt([ackOk(), ackOk()], buildItem(), ACK_PAYLOAD), (e) => e.code === 'PO_ACK_RESPONSE_ARRAY')
})

// —— 切片 F：PO 队列状态机（能力门控 → 录入 → Save Intent → 单次 Save → 回查 → ACK → verified）——
import { createLedger } from '../scripts/windows/gr-worker/ledger.mjs'
import { createPoLedger } from '../scripts/windows/gr-worker/po-ledger.mjs'

function poDraft(item) {
  return {
    draft_id: `D-${item.po_id}`,
    po_id: item.po_id,
    supplier_code: item.supplier_code,
    lines: item.lines.map((l) => ({ ...l })),
  }
}

function makePoHarness({
  padReady = true,
  ackReady = true,
  allowReal = true,
  pad = {},
  ack = {},
  readBack = {},
  preflight = {},
  accountCheck = null,
  ledgerImpl = null,
} = {}) {
  const calls = { enter: 0, commit: 0, readBack: 0, preflight: 0, ack: [], mappingAck: [] }
  const item = validatePoItem(buildItem())
  const ledger = ledgerImpl ?? createLedger({})
  const records = []
  const wrapped = {
    get: (id) => ledger.get(id),
    record: (e) => { records.push(e); return ledger.record(e) },
  }
  const preflightAdapter = {
    check: async (it) => {
      calls.preflight++
      if (preflight.check) return preflight.check(it)
      return { ok: true, intent: { id: 'i1', po_id: it.po_id, xlsx_sha256: it.xlsx_sha256, state: 'delivered' } }
    },
  }
  const padPo = {
    isReady: () => padReady,
    enterPo: async (it) => { calls.enter++; return pad.enterPo ? pad.enterPo(it) : poDraft(it) },
    commitPo: async (it, d) => { calls.commit++; return pad.commitPo ? pad.commitPo(it, d) : { saved: true } },
  }
  const ackAdapter = {
    isReady: async () => (ack.isReady ? ack.isReady() : ackReady),
    send: async (p) => { calls.ack.push(p); return ack.send ? ack.send(p) : ackOk() },
  }
  const mappingAckAdapter = {
    isReady: async () => true,
    send: async (p) => { calls.mappingAck.push(p); return { ok: true } },
  }
  const readBackPo = async (it, opts = {}) => {
    calls.readBack++
    if (opts.purpose === 'preexistence') {
      if (readBack.preThrow) throw new Error('bridge down before save')
      if (readBack.preexisting) {
        return {
          bridge_ok: true,
          po_ref: it.po_id,
          irs_po_no: 'PO26000778',
          doc_nos: ['PO26000778'],
          row_count: 1,
          supplier_code: it.supplier_code,
          lines: [{ item_code: 'X', uom: 'UNIT', qty: '1', unit_price: '1', doc_no: 'PO26000778', po_ref: it.po_id, acct_code: it.supplier_code }],
        }
      }
      if (readBack.preUnknown) return {}
      if (readBack.preShape !== undefined) return readBack.preShape
      return {
        bridge_ok: true,
        po_ref: null,
        irs_po_no: null,
        doc_nos: [],
        row_count: 0,
        supplier_code: null,
        lines: [],
      }
    }
    if (readBack.observe) readBack.observe(it)
    return readBack.fn ? readBack.fn(it) : evidence({
      po_ref: it.po_id,
      lines: it.lines.map((l) => ({
        item_code: l.item_code,
        uom: l.uom,
        qty: l.qty,
        unit_price: l.unit_price,
        doc_no: 'PO26000778',
        po_ref: it.po_id,
        acct_code: it.supplier_code,
      })),
    })
  }
  readBackPo.isReady = async () => {
    if (readBack.isReadyThrow) throw new Error('bridge down')
    return readBack.ready !== false
  }
  const worker = createPoWorker({
    padPo,
    readBackPo,
    ack: ackAdapter,
    mappingAck: mappingAckAdapter,
    preflight: preflight === null ? null : preflightAdapter,
    accountCheck,
    ledger: wrapped,
    allowReal,
    log: { log() {}, error() {} },
  })
  return { worker, item, calls, records, ledger }
}

test('PO 状态机 happy path：能力就绪后按 录入→Save Intent→保存一次→回查→ACK 顺序，终态 verified', async () => {
  const { worker, item, calls, records } = makePoHarness()
  const r = await worker.processItem(item)
  assert.equal(r.status, 'verified')
  assert.equal(r.terminal, true)
  assert.equal(calls.enter, 1)
  assert.equal(calls.commit, 1)
  assert.equal(calls.readBack, 2) // 保存前 IRS 预存在查询 + 保存后回查
  assert.equal(calls.ack.length, 1)
  assert.deepEqual(calls.ack[0], buildPoAckPayload(item, { irsPoNo: 'PO26000778' }))
  assert.equal(calls.mappingAck.length, 1)
  assert.equal(calls.mappingAck[0].po_id, 'PO-123456')
  assert.equal(calls.mappingAck[0].irs_po_no, 'PO26000778')
  assert.equal(calls.mappingAck[0].evidence.checked_by, 'tj-worker-sql-readback')
  assert.equal(calls.mappingAck[0].evidence.po_ref, 'PO-123456')
  assert.deepEqual(records.map((e) => e.status), [
    'received', 'push_intent_verified', 'irs_preexistence_zero', 'po_entered', 'save_attempted', 'committed', 'readback_verified', 'mapping_ack_attempted', 'mapping_ack_done', 'ack_attempted', 'ack_accepted', 'verified',
  ])
  // Save Intent 必须先于实际 Save
  const iIntent = records.findIndex((e) => e.status === 'save_attempted')
  const iCommit = records.findIndex((e) => e.status === 'committed')
  assert.ok(iIntent >= 0 && iCommit > iIntent)
})

test('授权门禁：默认 allowReal=false，即使能力全就绪也绝不录入/Save/ACK（能力≠授权）', async () => {
  const { worker, item, calls, records } = makePoHarness({ allowReal: false })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'real_not_authorized')
  assert.equal(r.terminal, false)
  assert.equal(calls.enter, 0)
  assert.equal(calls.commit, 0)
  assert.equal(calls.readBack, 0)
  assert.equal(calls.ack.length, 0)
  assert.ok(records.some((e) => e.status === 'real_not_authorized'))
})

test('授权门禁：只有布尔 true 放行，字符串 "true" 仍拒绝（入口须显式 TJ_PO_ALLOW_REAL=true）', async () => {
  for (const allowReal of [null, 'true', '1', 1, {}]) {
    const { worker, item, calls } = makePoHarness({ allowReal })
    const r = await worker.processItem(item)
    assert.equal(r.status, 'real_not_authorized', `allowReal=${JSON.stringify(allowReal)} 不应放行`)
    assert.equal(calls.commit, 0)
  }
})

test('isPoRealAuthorized：仅环境值字面量 "true" 返回 true', () => {
  assert.equal(isPoRealAuthorized({ TJ_PO_ALLOW_REAL: 'true' }), true)
  for (const v of [undefined, '', 'TRUE', '1', 'yes', true]) {
    assert.equal(isPoRealAuthorized({ TJ_PO_ALLOW_REAL: v }), false)
  }
})

test('verifyPoReadBackEvidence：po_ref/doc_nos 必须严格存在且唯一，不能缺字段绕过', () => {
  const item = buildItem()
  assert.throws(() => verifyPoReadBackEvidence(evidence({ po_ref: undefined }), item), (e) => e.code === 'PO_READBACK_PO_REF')
  assert.throws(() => verifyPoReadBackEvidence(evidence({ po_ref: '' }), item), (e) => e.code === 'PO_READBACK_PO_REF')
  assert.throws(() => verifyPoReadBackEvidence(evidence({ doc_nos: undefined }), item), (e) => e.code === 'PO_READBACK_DOC')
  assert.throws(() => verifyPoReadBackEvidence(evidence({ doc_nos: [] }), item), (e) => e.code === 'PO_READBACK_DOC')
  // 输入 po_ref 冒充 SQL 证据：rows 的 POH_Reference 是别的单 → 必须拒绝
  assert.throws(
    () => verifyPoReadBackEvidence(evidence({ po_ref: 'PO-654321' }), item),
    (e) => e.code === 'PO_READBACK_PO_REF',
  )
})

test('verifyPoReadBackEvidence：每行 POH_DocNo/POH_Reference/POH_ACCTCODE 必须与唯一 header 一致', () => {
  const item = buildItem()
  for (const patch of [
    { doc_no: 'PO26000779' },
    { po_ref: 'PO-654321' },
    { acct_code: '9999/X' },
    { doc_no: undefined },
    { po_ref: undefined },
    { acct_code: undefined },
  ]) {
    const bad = evidence()
    bad.lines[1] = { ...bad.lines[1], ...patch }
    assert.throws(
      () => verifyPoReadBackEvidence(bad, item),
      (e) => e.code === 'PO_READBACK_HEADER',
      `行 header ${JSON.stringify(patch)} 必须被拒绝`,
    )
  }
})

test('verifyPoReadBackEvidence：按 JSON tuple 多重集比较，字段内 "|" 不与分隔符串碰撞', () => {
  const item = buildItem({
    lines: [{ line_no: 1, item_code: 'A|B', description: 'x', uom: 'UNIT', qty: '1', unit_price: '2' }],
  })
  // 旧实现拼 'A|B|UNIT|1|2'，这条证据拼出的字符串相同但字段语义不同 -> 必须拒绝
  const collision = evidence({
    lines: [
      { item_code: 'A', uom: 'B|UNIT', qty: '1', unit_price: '2', doc_no: 'PO26000778', po_ref: 'PO-123456', acct_code: '4000/C17' },
    ],
  })
  assert.throws(() => verifyPoReadBackEvidence(collision, item), (e) => e.code === 'PO_READBACK_LINES')
  // 精确 tuple 才算通过
  const exact = evidence({
    lines: [
      { item_code: 'A|B', uom: 'UNIT', qty: '1', unit_price: '2', doc_no: 'PO26000778', po_ref: 'PO-123456', acct_code: '4000/C17' },
    ],
  })
  assert.equal(verifyPoReadBackEvidence(exact, item).irs_po_no, 'PO26000778')
})

test('IRS 账户门控：accountCheck=false → waiting_account 非终态，不录入/Save/ACK', async () => {
  const { worker, item, calls, records } = makePoHarness({ accountCheck: async () => false })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'waiting_account')
  assert.equal(r.terminal, false)
  assert.equal(calls.enter + calls.commit + calls.ack.length, 0)
  assert.ok(records.some((e) => e.status === 'waiting_account'))
})

test('IRS 账户门控：accountCheck 抛错 → waiting_account（fail-closed）', async () => {
  const { worker, item, calls } = makePoHarness({ accountCheck: async () => { throw new Error('bridge down') } })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'waiting_account')
  assert.equal(calls.enter + calls.commit, 0)
})

test('IRS 账户门控：accountCheck=true → 正常走完 verified', async () => {
  const { worker, item } = makePoHarness({ accountCheck: async () => true })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'verified')
})

test('预检：缺 preflight 适配器 → waiting_capability，不录入/Save', async () => {
  const { worker, item, calls } = makePoHarness({ preflight: null })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'waiting_capability')
  assert.ok(r.missing.includes('po_preflight'))
  assert.equal(calls.enter + calls.commit + calls.ack.length, 0)
})

test('预检：本单 push_intent 缺失/未 delivered → waiting_push_intent 非终态，不录入/Save', async () => {
  for (const code of ['PO_PUSH_INTENT_MISSING', 'PO_PUSH_INTENT_NOT_DELIVERED']) {
    const { worker, item, calls } = makePoHarness({ preflight: { check: async () => ({ ok: false, code }) } })
    const r = await worker.processItem(item)
    assert.equal(r.status, 'waiting_push_intent')
    assert.equal(r.terminal, false)
    assert.equal(r.code, code)
    assert.equal(calls.enter + calls.commit + calls.ack.length, 0)
  }
})

test('预检：本单 xlsx_sha256 不符/歧义/非法 → needs_review 终态，不录入/Save', async () => {
  for (const code of ['PO_PUSH_INTENT_SHA_MISMATCH', 'PO_PUSH_INTENT_AMBIGUOUS', 'PO_PREFLIGHT_INVALID']) {
    const { worker, item, calls } = makePoHarness({ preflight: { check: async () => ({ ok: false, code }) } })
    const r = await worker.processItem(item)
    assert.equal(r.status, 'needs_review')
    assert.equal(r.terminal, true)
    assert.equal(r.reason, 'push_intent_mismatch')
    assert.equal(calls.enter + calls.commit + calls.ack.length, 0)
  }
})

test('预检：查询异常/鉴权失败 → needs_review（结果不明，禁止继续）', async () => {
  for (const code of ['PO_PREFLIGHT_ERROR', 'PO_PREFLIGHT_AUTH', 'PO_PREFLIGHT_HTTP', 'PO_PREFLIGHT_RESPONSE']) {
    const { worker, item, calls } = makePoHarness({ preflight: { check: async () => ({ ok: false, code }) } })
    const r = await worker.processItem(item)
    assert.equal(r.status, 'needs_review')
    assert.equal(r.reason, 'push_intent_preflight_error')
    assert.equal(calls.enter + calls.commit + calls.ack.length, 0)
  }
})

test('预检：IRS 已存在同 po_ref 的单据 → needs_review(irs_po_exists)，绝不重录', async () => {
  const { worker, item, calls } = makePoHarness({ readBack: { preexisting: true } })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(r.reason, 'irs_po_exists')
  assert.equal(calls.enter + calls.commit + calls.ack.length, 0)
})

test('预检：IRS 查回不是明确零行证据（空对象/缺字段）→ needs_review(irs_preexistence_unknown)，不录入', async () => {
  for (const readBack of [{ preUnknown: true }, { preShape: { bridge_ok: true } }, { preShape: { bridge_ok: true, row_count: 0 } }]) {
    const { worker, item, calls } = makePoHarness({ readBack })
    const r = await worker.processItem(item)
    assert.equal(r.status, 'needs_review')
    assert.equal(r.reason, 'irs_preexistence_unknown')
    assert.equal(calls.enter + calls.commit + calls.ack.length, 0)
  }
})

test('预检：IRS 查回异常 → needs_review(irs_preexistence_unknown)，不录入', async () => {
  const { worker, item, calls } = makePoHarness({ readBack: { preThrow: true } })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'needs_review')
  assert.equal(r.reason, 'irs_preexistence_unknown')
  assert.equal(calls.enter + calls.commit + calls.ack.length, 0)
})

test('能力不齐（PAD 未就绪 / ACK 未就绪 / ACK 探测异常）：waiting_capability 非终态，绝不录入/Save/ACK', async () => {
  for (const opts of [
    { padReady: false },
    { ackReady: false },
    { ack: { isReady: async () => { throw new Error('probe down') } } },
    { readBack: { ready: false } },
    { readBack: { isReadyThrow: true } },
  ]) {
    const { worker, item, calls } = makePoHarness(opts)
    const r = await worker.processItem(item)
    assert.equal(r.status, 'waiting_capability')
    assert.equal(r.terminal, false)
    assert.equal(calls.enter, 0)
    assert.equal(calls.commit, 0)
    assert.equal(calls.readBack, 0)
    assert.equal(calls.ack.length, 0)
  }
})

test('PO 账本完整性失败（撕裂/替换/丢失）→ needs_review，绝不录入/Save/ACK', async () => {
  const { item, calls, records, ledger } = makePoHarness()
  const corrupted = {
    get: (id) => ledger.get(id),
    record: (e) => { records.push(e); return ledger.record(e) },
    integrity: () => ({ ok: false, reason: 'malformed_line' }),
  }
  const worker = createPoWorker({
    padPo: { isReady: () => true, enterPo: async () => { calls.enter++; return {} }, commitPo: async () => { calls.commit++; return { saved: true } } },
    readBackPo: Object.assign(async () => evidence(), { isReady: async () => true }),
    ack: { isReady: async () => true, send: async () => ackOk() },
    mappingAck: { isReady: async () => true, send: async () => ({ ok: true }) },
    ledger: corrupted,
    allowReal: true,
    log: { log() {}, error() {} },
  })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(r.reason, 'ledger_integrity_unknown')
  assert.equal(calls.enter, 0)
  assert.equal(calls.commit, 0)
  assert.equal(calls.ack.length, 0)
  assert.equal(records.length, 0, '损坏账本不得再写入')
})

test('PO 账本 fsync 失败（save_attempted 未落盘）→ 不进入 Save，异常上抛由 runtime 转 Failed', async () => {
  const { item, calls } = makePoHarness()
  const flaky = {
    get: () => null,
    record: (e) => {
      if (e.status === 'save_attempted') { const err = new Error('fsync EIO'); err.code = 'PO_LEDGER_FSYNC'; throw err }
      return {}
    },
  }
  const worker = createPoWorker({
    padPo: {
      isReady: () => true,
      enterPo: async (it) => { calls.enter++; return poDraft(it) },
      commitPo: async () => { calls.commit++; return { saved: true } },
    },
    readBackPo: Object.assign(async (it, opts = {}) => {
      if (opts.purpose === 'preexistence') {
        return { bridge_ok: true, po_ref: null, irs_po_no: null, doc_nos: [], row_count: 0, supplier_code: null, lines: [] }
      }
      return evidence()
    }, { isReady: async () => true }),
    ack: { isReady: async () => true, send: async () => ackOk() },
    mappingAck: { isReady: async () => true, send: async () => ({ ok: true }) },
    preflight: { check: async (it) => ({ ok: true, intent: { id: 'i1', po_id: it.po_id, xlsx_sha256: it.xlsx_sha256, state: 'delivered' } }) },
    ledger: flaky,
    allowReal: true,
    log: { log() {}, error() {} },
  })
  await assert.rejects(() => worker.processItem(item), (e) => e.code === 'PO_LEDGER_FSYNC')
  assert.equal(calls.enter, 1)
  assert.equal(calls.commit, 0, 'save_attempted 未持久化时绝不允许 Save')
  assert.equal(calls.ack.length, 0)
})

test('重复与 SHA：同单同 SHA 已 verified → duplicate_skipped；同单不同 SHA → sha_conflict（都不再动作）', async () => {
  const { worker, item, calls } = makePoHarness()
  await worker.processItem(item)
  const r1 = await worker.processItem(item)
  assert.equal(r1.status, 'duplicate_skipped')
  assert.equal(r1.prior_status, 'verified')
  assert.equal(calls.commit, 1)

  const changed = structuredClone(item)
  changed.xlsx_sha256 = 'b'.repeat(64)
  const r2 = await worker.processItem(changed)
  assert.equal(r2.status, 'sha_conflict')
  assert.equal(r2.terminal, true)
  assert.equal(calls.commit, 1)
})

test('受保护历史单：validate 阶段即阻断，不触碰 PAD/ACK', async () => {
  const { worker, item, calls } = makePoHarness()
  const r = await worker.processItem({ ...item, po_id: 'PO-000011' })
  assert.equal(r.status, 'blocked_protected')
  assert.equal(r.terminal, true)
  assert.equal(calls.enter + calls.commit + calls.ack.length, 0)
})

test('崩溃恢复：Save Intent 已落盘但未完成 → needs_review（可能已保存，绝不自动重试）', async () => {
  const { worker, item, calls, ledger } = makePoHarness()
  ledger.record({ task_id: item.task_id, payload_sha256: item.xlsx_sha256, phase: 'save_intent', status: 'save_attempted', terminal: false })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(r.reason, 'save_intent_interrupted')
  assert.equal(calls.enter + calls.commit + calls.ack.length, 0)
})

test('崩溃恢复：ACK Intent 已落盘但未确认 → needs_review，绝不重发 ACK', async () => {
  const { worker, item, calls, ledger } = makePoHarness()
  ledger.record({ task_id: item.task_id, payload_sha256: item.xlsx_sha256, phase: 'ack', status: 'ack_attempted', terminal: false })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'needs_review')
  assert.equal(r.reason, 'ack_intent_interrupted')
  assert.equal(calls.ack.length, 0)
})

test('录入失败/超时/身份不符 → needs_review 终态（UI 可能已有草稿，禁自动重录），不进入 Save Intent', async () => {
  for (const opts of [
    { pad: { enterPo: async () => { throw new Error('PAD entry timeout') } } },
    { pad: { enterPo: async () => ({ ok: false, code: 'PAD_IPC_RESPONSE_IDENTITY', error: 'request_id mismatch' }) } },
  ]) {
    const { worker, item, calls } = makePoHarness(opts)
    const r = await worker.processItem(item)
    assert.equal(r.status, 'needs_review')
    assert.equal(r.terminal, true)
    assert.equal(r.reason, 'entry_uncertain')
    assert.equal(calls.commit, 0)
    assert.equal(calls.ack.length, 0)
  }
})

test('草稿核对不符 → needs_review 终态（UI 已有草稿，禁自动重录），不 Save、不 ACK', async () => {
  const { worker, item, calls } = makePoHarness({
    pad: { enterPo: async (it) => ({ ...poDraft(it), lines: it.lines.map((l) => ({ ...l, qty: '999' })) }) },
  })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(r.reason, 'reconcile_failed')
  assert.equal(calls.commit, 0)
  assert.equal(calls.ack.length, 0)
})

test('Save 超时/结果不明 → needs_review 终态，不重试、不回查、不 ACK', async () => {
  const { worker, item, calls, records } = makePoHarness({
    pad: { commitPo: async () => { throw new Error('PAD save timeout') } },
  })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(calls.commit, 1)
  assert.equal(calls.readBack, 1) // 只有保存前 IR 预存在查询，保存失败后不再回查
  assert.equal(calls.ack.length, 0)
  assert.ok(records.some((e) => e.status === 'save_attempted'))
})

test('Save 明确失败(saved:false) → needs_review，不回报成功', async () => {
  const { worker, item, calls } = makePoHarness({ pad: { commitPo: async () => ({ saved: false, error: 'IRS reject' }) } })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(calls.ack.length, 0)
})

test('回查缺行/不一致 → needs_review，绝不构造 ACK', async () => {
  const { worker, item, calls } = makePoHarness({
    readBack: { fn: (it) => evidence({ po_ref: it.po_id, lines: [evidence().lines[0]] }) },
  })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(calls.ack.length, 0)
})

test('ACK 业务拒绝(PO_ACK_SHA_MISMATCH) → needs_review 终态并保留 code', async () => {
  const { worker, item, calls } = makePoHarness({
    ack: { send: async () => ackOk({ accepted: false, rejected: true, state: 'needs_review', code: 'PO_ACK_SHA_MISMATCH' }) },
  })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'needs_review')
  assert.equal(r.code, 'PO_ACK_SHA_MISMATCH')
  assert.equal(calls.ack.length, 1)
})

test('ACK 网络/超时/身份不符 → needs_review，绝不重发', async () => {
  const { worker, item, calls } = makePoHarness({
    ack: { send: async () => { throw new Error('PO_ACK_TIMEOUT') } },
  })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(calls.ack.length, 1)
})

test('ACK replay(accepted) → verified 且标记 replayed', async () => {
  const { worker, item } = makePoHarness({
    ack: { send: async () => ackOk({ accepted: false, replayed: true, code: 'PO_ACK_REPLAY' }) },
  })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'verified')
  assert.equal(r.replayed, true)
})

test('PAD 候选 commitSave（CCommitSaved 恒 false，仅 confirm_clicked=true）→ needs_review(save_unverified_by_pad)，绝不宣称保存成功、不 ACK', async () => {
  const { worker, item, calls, records } = makePoHarness({
    pad: {
      commitPo: async () => ({
        saved: false,
        confirm_clicked: true,
        pad_saved_flag: false,
        reason: 'SAVE_CONFIRM_CLICKED_UNVERIFIED_READBACK_REQUIRED',
      }),
    },
  })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(r.reason, 'save_unverified_by_pad')
  assert.equal(calls.readBack, 1) // 仅保存前 IRS 预存在查询；未确认保存不做回查
  assert.equal(calls.ack.length, 0)
  const last = records[records.length - 1]
  assert.equal(last.pad_reason, 'SAVE_CONFIRM_CLICKED_UNVERIFIED_READBACK_REQUIRED')
})

test('崩溃恢复：ACK 已被服务端接受(ack_accepted) → 直接恢复为 verified，绝不再次录入/Save/ACK', async () => {
  const { worker, item, calls, ledger } = makePoHarness()
  ledger.record({
    task_id: item.task_id,
    payload_sha256: item.xlsx_sha256,
    phase: 'ack',
    status: 'ack_accepted',
    terminal: false,
    irs_po_no: 'PO26000778',
  })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'verified')
  assert.equal(r.terminal, true)
  assert.equal(r.reason, 'recovered_ack_accepted')
  assert.equal(calls.enter + calls.commit + calls.ack.length, 0)
})

// —— 切片 G：PAD 提交回执（CCommitSaved 恒 false）的严格语义 ——
// 统一协议（主脑定，不得改字段）：
//   { outcome:'submitted_unverified', confirmation_clicked:true, po_id, supplier_code,
//     xlsx_sha256, draft_id }，且 draft_id 必须来自当前 draft 且非空、严格相等。
// 该回执只证明「已点击 Save+Yes 且身份属于本单本次草稿」，不证明过账：
// 只允许进入独立 SQL 回查，绝不标记 saved/verified。
function commitReceipt(item, draft, overrides = {}) {
  return {
    outcome: 'submitted_unverified',
    confirmation_clicked: true,
    po_id: item.po_id,
    supplier_code: item.supplier_code,
    xlsx_sha256: item.xlsx_sha256,
    draft_id: draft?.draft_id,
    ...overrides,
  }
}

test('verifyPoCommitReceipt：协议字段齐全且身份绑定当前条目/草稿 → 仅 outcome=submitted_unverified', async () => {
  const { verifyPoCommitReceipt } = await import('../scripts/windows/gr-worker/po-worker-core.mjs')
  const item = buildItem()
  const draft = poDraft(item)
  const r = verifyPoCommitReceipt(commitReceipt(item, draft), item, draft)
  assert.deepEqual(r, { outcome: 'submitted_unverified' })
  assert.equal(Object.hasOwn(r, 'saved'), false, '提交回执不得产出 saved 语义')
  // 大写 SHA 归一后仍属于同一文件
  assert.deepEqual(
    verifyPoCommitReceipt(commitReceipt(item, draft, { xlsx_sha256: item.xlsx_sha256.toUpperCase() }), item, draft),
    { outcome: 'submitted_unverified' },
  )
  // 兼容路径：旧 {saved:true} 仍按 saved 处理（SQL 回查仍然必需，见状态机测试）
  assert.deepEqual(verifyPoCommitReceipt({ saved: true }, item, draft), { outcome: 'saved' })
})

test('verifyPoCommitReceipt：旧 {saved:false,confirm_clicked:true}、saved 字符串 true、缺字段、串单 → 全部拒绝', async () => {
  const { verifyPoCommitReceipt } = await import('../scripts/windows/gr-worker/po-worker-core.mjs')
  const item = buildItem()
  const draft = poDraft(item)
  const cases = [
    // 旧 PAD 候选形状：不得自动提升为提交回执
    [{ saved: false, confirm_clicked: true, reason: 'SAVE_CONFIRM_CLICKED_UNVERIFIED_READBACK_REQUIRED' }, 'PO_COMMIT_RECEIPT_INVALID'],
    [commitReceipt(item, draft, { saved: true }), 'PO_COMMIT_RECEIPT_INVALID'], // 自相矛盾：saved:true + outcome=submitted_unverified
    [commitReceipt(item, draft, { saved: 'true' }), 'PO_COMMIT_RECEIPT_INVALID'], // 字符串 true 不算
    [commitReceipt(item, draft, { outcome: 'saved' }), 'PO_COMMIT_RECEIPT_INVALID'],
    [commitReceipt(item, draft, { outcome: 'submitted' }), 'PO_COMMIT_RECEIPT_INVALID'],
    [commitReceipt(item, draft, { outcome: undefined }), 'PO_COMMIT_RECEIPT_INVALID'],
    [commitReceipt(item, draft, { confirmation_clicked: 'true' }), 'PO_COMMIT_RECEIPT_UNCONFIRMED'],
    [commitReceipt(item, draft, { confirmation_clicked: 1 }), 'PO_COMMIT_RECEIPT_UNCONFIRMED'],
    [commitReceipt(item, draft, { confirmation_clicked: false }), 'PO_COMMIT_RECEIPT_UNCONFIRMED'],
    [commitReceipt(item, draft, { po_id: 'PO-654321' }), 'PO_COMMIT_RECEIPT_IDENTITY'],
    [commitReceipt(item, draft, { po_id: undefined }), 'PO_COMMIT_RECEIPT_IDENTITY'],
    [commitReceipt(item, draft, { supplier_code: '9999/X' }), 'PO_COMMIT_RECEIPT_IDENTITY'],
    [commitReceipt(item, draft, { supplier_code: undefined }), 'PO_COMMIT_RECEIPT_IDENTITY'],
    [commitReceipt(item, draft, { xlsx_sha256: 'b'.repeat(64) }), 'PO_COMMIT_RECEIPT_IDENTITY'],
    [commitReceipt(item, draft, { xlsx_sha256: undefined }), 'PO_COMMIT_RECEIPT_IDENTITY'],
    [commitReceipt(item, draft, { xlsx_sha256: 'not-a-sha' }), 'PO_COMMIT_RECEIPT_IDENTITY'],
    [null, 'PO_COMMIT_RECEIPT_INVALID'],
    [[], 'PO_COMMIT_RECEIPT_INVALID'],
    ['submitted_unverified', 'PO_COMMIT_RECEIPT_INVALID'],
  ]
  for (const [receipt, code] of cases) {
    assert.throws(
      () => verifyPoCommitReceipt(receipt, item, draft),
      (e) => e.code === code,
      `回执 ${JSON.stringify(receipt)} 应以 ${code} 拒绝`,
    )
  }
})

test('verifyPoCommitReceipt：draft_id 必须由当前草稿提供且严格一致（缺失/串草稿都拒绝）', async () => {
  const { verifyPoCommitReceipt } = await import('../scripts/windows/gr-worker/po-worker-core.mjs')
  const item = buildItem()
  const draft = poDraft(item)
  const noDraftId = { ...draft }
  delete noDraftId.draft_id
  // 草稿无 draft_id → 回执身份无法绑定
  assert.throws(
    () => verifyPoCommitReceipt(commitReceipt(item, draft), item, noDraftId),
    (e) => e.code === 'PO_COMMIT_RECEIPT_IDENTITY',
  )
  // 草稿 draft_id 为空串 → 同样不算
  assert.throws(
    () => verifyPoCommitReceipt(commitReceipt(item, draft, { draft_id: '' }), item, { ...draft, draft_id: '' }),
    (e) => e.code === 'PO_COMMIT_RECEIPT_IDENTITY',
  )
  // 回执缺 draft_id / 指向别的草稿 → 拒绝
  assert.throws(
    () => verifyPoCommitReceipt(commitReceipt(item, draft, { draft_id: undefined }), item, draft),
    (e) => e.code === 'PO_COMMIT_RECEIPT_IDENTITY',
  )
  assert.throws(
    () => verifyPoCommitReceipt(commitReceipt(item, draft, { draft_id: 'D-other' }), item, draft),
    (e) => e.code === 'PO_COMMIT_RECEIPT_IDENTITY',
  )
})

test('提交未核验 → 账本 submitted_unverified（不标 saved/committed）→ 独立 SQL 回查 → ACK → verified', async () => {
  let observed = null
  const readBackOpts = {}
  const h = makePoHarness({
    pad: { commitPo: async (it, d) => commitReceipt(it, d) },
    readBack: readBackOpts,
  })
  // 保存后回查发生时，账本必须已经是 submitted_unverified（而不是 saved/committed）
  readBackOpts.observe = (it) => { observed = h.ledger.get(it.task_id)?.status }
  const r = await h.worker.processItem(h.item)
  assert.equal(r.status, 'verified')
  assert.equal(r.terminal, true)
  const statuses = h.records.map((e) => e.status)
  assert.ok(statuses.includes('save_attempted'), '提交前必须先落 Save Intent')
  assert.ok(statuses.includes('submitted_unverified'), '提交后账本状态必须是 submitted_unverified')
  assert.ok(!statuses.includes('committed'), '提交未核验不得记为 committed/saved')
  assert.ok(statuses.indexOf('save_attempted') < statuses.indexOf('submitted_unverified'))
  assert.ok(statuses.indexOf('submitted_unverified') < statuses.indexOf('readback_verified'))
  assert.equal(observed, 'submitted_unverified', 'SQL 回查时账本状态必须仍是 submitted_unverified')
  assert.equal(h.calls.commit, 1)
  assert.equal(h.calls.readBack, 2)
  assert.equal(h.calls.ack.length, 1, '只有 SQL 逐行核验通过后才允许 ACK')
})

test('提交未核验后 SQL 回查失败/异常 → needs_review 终态，无 ACK，不重试', async () => {
  for (const readBack of [
    { fn: (it) => evidence({ po_ref: it.po_id, lines: [evidence().lines[0]] }) }, // 缺行
    { fn: (it) => { throw new Error('bridge down after save') } }, // 查回异常
    { fn: (it) => evidence({ po_ref: it.po_id, irs_po_no: 'PO26000779', doc_nos: ['PO26000778', 'PO26000779'] }) }, // 跨单
  ]) {
    const { worker, item, calls, records } = makePoHarness({
      pad: { commitPo: async (it, d) => commitReceipt(it, d) },
      readBack,
    })
    const r = await worker.processItem(item)
    assert.equal(r.status, 'needs_review')
    assert.equal(r.terminal, true)
    assert.equal(r.reason, 'readback_failed')
    assert.equal(calls.commit, 1, '绝不重试 Save')
    assert.equal(calls.readBack, 2)
    assert.equal(calls.ack.length, 0, 'SQL 未通过绝不 ACK')
    assert.ok(!records.some((e) => e.status === 'verified'))
    assert.ok(!records.some((e) => e.status === 'ack_attempted'))
  }
})

test('提交回执串单（po_id/supplier/SHA/draft 不符）→ needs_review(commit_receipt_mismatch)，不进入 SQL 回查、不 ACK', async () => {
  for (const overrides of [
    { po_id: 'PO-654321' },
    { supplier_code: '9999/X' },
    { xlsx_sha256: 'b'.repeat(64) },
  ]) {
    const { worker, item, calls, records } = makePoHarness({
      pad: { commitPo: async (it, d) => commitReceipt(it, d, overrides) },
    })
    const r = await worker.processItem(item)
    assert.equal(r.status, 'needs_review')
    assert.equal(r.terminal, true)
    assert.equal(r.reason, 'commit_receipt_mismatch')
    assert.equal(calls.commit, 1)
    assert.equal(calls.readBack, 1, '回执不符时不做保存后回查（只有保存前预存在查询）')
    assert.equal(calls.ack.length, 0)
    assert.ok(!records.some((e) => e.status === 'submitted_unverified'))
  }
})

test('提交回执 draft_id 串草稿 → needs_review(commit_receipt_mismatch)，不 ACK', async () => {
  const { worker, item, calls } = makePoHarness({
    pad: { commitPo: async (it, d) => commitReceipt(it, d, { draft_id: 'D-other' }) },
  })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'needs_review')
  assert.equal(r.reason, 'commit_receipt_mismatch')
  assert.equal(calls.readBack, 1)
  assert.equal(calls.ack.length, 0)
})

test('字符串 true（confirmation_clicked/saved）→ needs_review(commit_receipt_invalid)，不 ACK', async () => {
  for (const overrides of [
    { confirmation_clicked: 'true' },
    { saved: 'true' },
    { outcome: undefined },
  ]) {
    const { worker, item, calls, records } = makePoHarness({
      pad: { commitPo: async (it, d) => commitReceipt(it, d, overrides) },
    })
    const r = await worker.processItem(item)
    assert.equal(r.status, 'needs_review')
    assert.equal(r.terminal, true)
    assert.equal(r.reason, 'commit_receipt_invalid')
    assert.equal(calls.ack.length, 0)
    assert.ok(!records.some((e) => e.status === 'submitted_unverified'))
  }
})

test('重启：账本已记 submitted_unverified → needs_review(submitted_unverified_interrupted)，绝不再录入/Save/ACK', async () => {
  const { worker, item, calls, ledger } = makePoHarness()
  ledger.record({
    task_id: item.task_id,
    payload_sha256: item.xlsx_sha256,
    phase: 'commit',
    status: 'submitted_unverified',
    terminal: false,
  })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(r.reason, 'submitted_unverified_interrupted')
  assert.equal(calls.enter, 0)
  assert.equal(calls.commit, 0, '重启后绝不能再次 Save')
  assert.equal(calls.readBack, 0)
  assert.equal(calls.ack.length, 0)
})

test('旧 {saved:false,confirm_clicked:true} 保持 needs_review(save_unverified_by_pad)，不写入 submitted_unverified', async () => {
  const { worker, item, calls, records } = makePoHarness({
    pad: { commitPo: async () => ({ saved: false, confirm_clicked: true, reason: 'SAVE_CONFIRM_CLICKED_UNVERIFIED_READBACK_REQUIRED' }) },
  })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'needs_review')
  assert.equal(r.terminal, true)
  assert.equal(r.reason, 'save_unverified_by_pad')
  assert.equal(calls.readBack, 1)
  assert.equal(calls.ack.length, 0)
  assert.ok(!records.some((e) => e.status === 'submitted_unverified'))
})

// —— 复合授权证据（authorization）：必须在两项闸门通过后、enterPo 之前盖章 ——
test('授权证据：enterPo 收到复合 authorization（六字段、字面 true、SHA 绑定本单小写）', async () => {
  let seen = null
  const { worker, item, calls } = makePoHarness({
    pad: {
      enterPo: async (it) => {
        seen = it
        return poDraft(it)
      },
    },
  })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'verified')
  assert.equal(calls.enter, 1)
  assert.ok(seen, 'enterPo 必须被调用')

  const auth = seen.authorization
  assert.ok(auth && typeof auth === 'object' && !Array.isArray(auth), 'authorization 必须是对象（不得为单布尔/字符串）')
  assert.deepEqual(
    Object.keys(auth).sort(),
    ['authorized_at', 'authorized_by', 'entry_authorized', 'irs_preexistence_zero', 'push_intent_sha256', 'push_intent_verified'],
    'authorization 字段集合必须与契约完全一致',
  )
  assert.equal(auth.entry_authorized, true)
  assert.equal(auth.push_intent_verified, true)
  assert.equal(auth.irs_preexistence_zero, true)
  for (const k of ['entry_authorized', 'push_intent_verified', 'irs_preexistence_zero']) {
    assert.equal(typeof auth[k], 'boolean', `${k} 必须是布尔，不能是字符串 'true'`)
  }
  assert.equal(auth.push_intent_sha256, item.xlsx_sha256)
  assert.match(auth.push_intent_sha256, /^[0-9a-f]{64}$/, 'push_intent_sha256 必须是 64 位小写 hex')
  assert.equal(auth.authorized_by, 'po-worker')
  assert.match(auth.authorized_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/, 'authorized_at 必须是 ISO8601 UTC')
  assert.ok(!Number.isNaN(Date.parse(auth.authorized_at)))

  // 业务字段原样保留，可供 PAD 复核
  assert.equal(seen.task_id, item.task_id)
  assert.equal(seen.po_id, item.po_id)
  assert.deepEqual(seen.lines, item.lines)
})

test('授权证据：原始 item 不被改写，commit/回查沿用的仍是未盖章条目', async () => {
  let enterItem = null
  let commitItem = null
  const { worker, item } = makePoHarness({
    pad: {
      enterPo: async (it) => { enterItem = it; return poDraft(it) },
      commitPo: async (it) => { commitItem = it; return { saved: true } },
    },
  })
  const before = structuredClone(item)
  const r = await worker.processItem(item)
  assert.equal(r.status, 'verified')
  assert.equal(item.authorization, undefined, '不得把 authorization 写回原条目')
  assert.deepEqual(item, before)
  assert.notEqual(enterItem, item, 'enterPo 收到的必须是独立副本')
  assert.ok(enterItem.authorization, '副本带授权')
  assert.ok(commitItem, 'commit 必须被调用')
  assert.equal(commitItem.authorization, undefined, 'commit 用的仍是原条目（不带授权）')
})

test('授权证据：前置闸门未通过（无 delivered 投递意图）→ 不产生 authorization、不调用 enterPo', async () => {
  const { worker, item, calls } = makePoHarness({
    preflight: { check: async () => ({ ok: false, code: 'PO_PUSH_INTENT_MISSING', reason: 'intent_missing' }) },
  })
  const r = await worker.processItem(item)
  assert.notEqual(r.status, 'verified')
  assert.equal(calls.enter, 0, '闸门未过绝不下发录入')
})

test('授权证据：IRS 已有同 po_ref → 不录入、不盖章', async () => {
  const { worker, item, calls } = makePoHarness({ readBack: { preexisting: true } })
  const r = await worker.processItem(item)
  assert.equal(r.status, 'needs_review')
  assert.equal(r.reason, 'irs_po_exists')
  assert.equal(calls.enter, 0)
})

test('缺口3：entry draft 空（EVIDENCE_MISSING / NOT_SUBMITTED）→ needs_review 且 skip_safe=true（明确失败可跳过）', async () => {
  for (const failClosed of ['PO_ENTER_EVIDENCE_MISSING_FAILCLOSED', 'PO_ENTER_NOT_SUBMITTED_FAILCLOSED']) {
    const { worker, item } = makePoHarness({
      pad: { enterPo: async () => { throw new Error(`PAD_IPC_po_enter_FAILED: TJIPC_${failClosed}`) } },
    })
    const r = await worker.processItem(item)
    assert.equal(r.status, 'needs_review')
    assert.equal(r.reason, 'entry_uncertain')
    assert.equal(r.skip_safe, true, `${failClosed} 应为明确失败、可跳过`)
  }
})

test('缺口3：entry 超时/坏响应 → needs_review 且 skip_safe 非 true（结果不明，仍 halt）', async () => {
  for (const msg of ['PAD_IPC_TIMEOUT: po_enter (po_id=PO-123456)', 'PAD_IPC_BAD_RESPONSE: malformed json']) {
    const { worker, item } = makePoHarness({
      pad: { enterPo: async () => { throw new Error(msg) } },
    })
    const r = await worker.processItem(item)
    assert.equal(r.status, 'needs_review')
    assert.equal(r.skip_safe, false, `${msg} 应为结果不明、不可跳过`)
  }
})

test('重试许可：entry 明确失败（skip_safe）+ 许可 sha 一致 → 记 retry_authorized 并重新录入', async () => {
  let fail = true
  const { worker, item, calls, records } = makePoHarness({
    ledgerImpl: createPoLedger({}),
    pad: { enterPo: async (it) => { if (fail) throw new Error('PAD_IPC_po_enter_FAILED: TJIPC_PO_ENTER_EVIDENCE_MISSING_FAILCLOSED'); return poDraft(it) } },
  })
  const r1 = await worker.processItem(item)
  assert.equal(r1.skip_safe, true)
  fail = false
  // 无许可：仍 duplicate_skipped
  const r2 = await worker.processItem(item)
  assert.equal(r2.status, 'duplicate_skipped')
  const r3 = await worker.processItem(item, { retryAuthorization: { xlsx_sha256: item.xlsx_sha256, reason: 'irs_window_restored' } })
  assert.equal(r3.status, 'verified')
  assert.ok(records.some((e) => e.status === 'retry_authorized'))
  assert.equal(calls.enter, 2)
})

test('重试许可：sha 不一致 → 拒绝（duplicate_skipped, retry_rejected）', async () => {
  const { worker, item } = makePoHarness({
    ledgerImpl: createPoLedger({}),
    pad: { enterPo: async () => { throw new Error('PAD_IPC_po_enter_FAILED: TJIPC_PO_ENTER_EVIDENCE_MISSING_FAILCLOSED') } },
  })
  await worker.processItem(item)
  const r = await worker.processItem(item, { retryAuthorization: { xlsx_sha256: 'f'.repeat(64) } })
  assert.equal(r.status, 'duplicate_skipped')
  assert.equal(r.retry_rejected, true)
})

test('重试许可：结果不明（skip_safe=false）的 needs_review 不放行', async () => {
  const { worker, item, calls } = makePoHarness({
    ledgerImpl: createPoLedger({}),
    pad: { enterPo: async () => { throw new Error('PAD_IPC_TIMEOUT: po_enter') } },
  })
  await worker.processItem(item)
  const r = await worker.processItem(item, { retryAuthorization: { xlsx_sha256: item.xlsx_sha256 } })
  assert.equal(r.status, 'duplicate_skipped')
  assert.equal(calls.enter, 1)
})

test('重试许可：Save 之后的状态（save_intent 中断）绝不放行', async () => {
  const { worker, item, calls } = makePoHarness({
    ledgerImpl: createPoLedger({}),
    pad: { commitPo: async () => { throw new Error('PAD_IPC_TIMEOUT: po_commit') } },
  })
  await worker.processItem(item)
  const r = await worker.processItem(item, { retryAuthorization: { xlsx_sha256: item.xlsx_sha256 } })
  assert.notEqual(r.status, 'verified')
  assert.equal(calls.commit, 1)
})
