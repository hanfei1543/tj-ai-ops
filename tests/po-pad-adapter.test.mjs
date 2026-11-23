// PO PAD 适配器：复用 IPC 文件队列，但动作/PAD 能力与 GR 完全分开。
// 当前 PAD Main 只声明 GR 动作 → isReady() 必须为 false（默认关闭），
// 只有心跳显式声明 po_enter/po_commit 能力才允许 PO 录入。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readdirSync, readFileSync, mkdirSync, existsSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createPoPadAdapter } from '../scripts/windows/gr-worker/po-pad-adapter.mjs'

function tmpDir() {
  return mkdtempSync(path.join(os.tmpdir(), 'po-pad-ipc-'))
}
function firstReqId(dir) {
  const f = readdirSync(path.join(dir, 'po-req')).find((x) => x.startsWith('req-') && x.endsWith('.json'))
  assert.ok(f, 'expected req file')
  return f.replace(/^req-/, '').replace(/\.json$/, '')
}
function writeResp(dir, id, body) {
  mkdirSync(path.join(dir, 'po-resp'), { recursive: true })
  writeFileSync(path.join(dir, 'po-resp', `resp-${id}.json`), JSON.stringify(body))
}
async function waitFor(fn, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (fn()) return
    await new Promise((r) => setTimeout(r, 10))
  }
  throw new Error('waitFor timeout')
}
const ITEM = {
  schema: 'tj.po.queue.xlsx.v1',
  task_id: 'po:PO-123456',
  po_id: 'PO-123456',
  xlsx_sha256: 'a'.repeat(64),
  supplier_code: '4000/C17',
  lines: [{ line_no: 1, item_code: '00101', uom: 'UNIT', qty: '2', unit_price: '2.5' }],
}

function identity(id, item, action) {
  return { request_id: id, action, task_id: item.task_id, po_id: item.po_id, xlsx_sha256: item.xlsx_sha256 }
}

test('isReady：按类型——无心跳 / 旧 GR 心跳 / 缺 PO 能力 均 false（默认关闭）', () => {
  const dir = tmpDir()
  const pad = createPoPadAdapter({ connected: true, ipcDir: dir })
  assert.equal(pad.isReady(), false)

  const hb = path.join(dir, 'po-heartbeat.json')
  // 旧 GR 心跳（即使带 PO 能力字段也不能证明 PO runner 就绪）
  writeFileSync(hb, JSON.stringify({
    schema: 'tj.gr.pad_ipc.heartbeat.v1',
    updated_at: new Date().toISOString(),
    capabilities: { po_enter: true, po_commit: true },
  }))
  assert.equal(pad.isReady(), false)

  writeFileSync(hb, JSON.stringify({ schema: 'tj.po.pad_ipc.heartbeat.v1', updated_at: new Date().toISOString() }))
  assert.equal(pad.isReady(), false)

  writeFileSync(hb, JSON.stringify({
    schema: 'tj.po.pad_ipc.heartbeat.v1',
    updated_at: new Date().toISOString(),
    capabilities: { po_enter: true },
  }))
  assert.equal(pad.isReady(), false)

  writeFileSync(hb, JSON.stringify({
    schema: 'tj.po.pad_ipc.heartbeat.v1',
    updated_at: new Date().toISOString(),
    capabilities: { po_enter: true, po_commit: true },
  }))
  assert.equal(pad.isReady(), false, '消费者未实现 expires_at 协议不得 ready')

  writeFileSync(hb, JSON.stringify({
    schema: 'tj.po.pad_ipc.heartbeat.v1',
    updated_at: new Date().toISOString(),
    capabilities: { po_enter: true, po_commit: true, po_ipc_expiry: true },
  }))
  assert.equal(pad.isReady(), true)

  writeFileSync(hb, JSON.stringify({
    schema: 'tj.po.pad_ipc.heartbeat.v1',
    updated_at: '2020-01-01T00:00:00Z',
    capabilities: { po_enter: true, po_commit: true, po_ipc_expiry: true },
  }))
  assert.equal(pad.isReady(), false)
})

test('enterPo：写 po_enter 请求（独立 schema/动作，不复用 GR saveEntry），返回 draft', async () => {
  const dir = tmpDir()
  const pad = createPoPadAdapter({ connected: true, ipcDir: dir, requestTimeoutMs: 3000, pollMs: 20 })
  const done = pad.enterPo(ITEM)
  setTimeout(() => {
    const id = firstReqId(dir)
    const req = JSON.parse(readFileSync(path.join(dir, 'po-req', `req-${id}.json`), 'utf8'))
    assert.equal(req.action, 'po_enter')
    assert.equal(req.schema, 'tj.po.pad_ipc.v1')
    assert.equal(req.po_id, 'PO-123456')
    assert.ok(req.expires_at, '请求必须带 expires_at 协议字段')
    assert.ok(Date.parse(req.expires_at) > Date.now(), 'expires_at 必须在未来')
    writeResp(dir, id, { ...identity(id, ITEM, 'po_enter'), ok: true, result: { po_id: 'PO-123456', lines: ITEM.lines } })
  }, 120)
  const draft = await done
  assert.equal(draft.po_id, 'PO-123456')
})

test('enterPo：响应 request_id/action/task_id/po_id/xlsx_sha256 任一不符 → 不当作草稿，返回明确失败且保留证据', async () => {
  for (const field of ['request_id', 'action', 'task_id', 'po_id', 'xlsx_sha256']) {
    const dir = tmpDir()
    const pad = createPoPadAdapter({ connected: true, ipcDir: dir, requestTimeoutMs: 2000, pollMs: 10 })
    let id = null
    const done = pad.enterPo(ITEM)
    setTimeout(() => {
      id = firstReqId(dir)
      const body = { ...identity(id, ITEM, 'po_enter'), ok: true, result: { marker: 'WRONG_RESPONSE' } }
      body[field] = field === 'xlsx_sha256' ? 'b'.repeat(64) : 'WRONG'
      writeResp(dir, id, body)
    }, 80)
    const r = await done
    assert.equal(r.ok, false, `${field} 不符不得当作草稿`)
    assert.equal(r.code, 'PAD_IPC_RESPONSE_IDENTITY')
    assert.equal(r.marker, undefined)
    // 错误证据必须保留（resp 原样保留）；未领取的 req 必须移出活动队列，防事后执行 Save
    assert.equal(existsSync(path.join(dir, 'po-req', `req-${id}.json`)), false)
    assert.equal(existsSync(path.join(dir, 'po-resp', `resp-${id}.json`)), true)
    const expired = readdirSync(path.join(dir, 'po-req', 'expired'))
    assert.ok(expired.some((f) => f === `req-${id}.expired.json`))
    const auditFile = expired.find((f) => f.endsWith('.identity_mismatch.json'))
    assert.ok(auditFile)
    const audit = JSON.parse(readFileSync(path.join(dir, 'po-req', 'expired', auditFile), 'utf8'))
    assert.equal(audit.reason, 'identity_mismatch')
    assert.equal(audit.req_present_at_timeout, true)
  }
})

test('enterPo：响应缺任一身份字段 → 不当作成功（缺失身份不能被当成通过）', async () => {
  for (const field of ['request_id', 'action', 'task_id', 'po_id', 'xlsx_sha256']) {
    const dir = tmpDir()
    const pad = createPoPadAdapter({ connected: true, ipcDir: dir, requestTimeoutMs: 2000, pollMs: 10 })
    let id = null
    const done = pad.enterPo(ITEM)
    setTimeout(() => {
      id = firstReqId(dir)
      const body = { ...identity(id, ITEM, 'po_enter'), ok: true, result: { marker: 'WRONG_RESPONSE' } }
      delete body[field]
      writeResp(dir, id, body)
    }, 80)
    const r = await done
    assert.equal(r.ok, false, `缺 ${field} 不得当作草稿`)
    assert.equal(r.code, 'PAD_IPC_RESPONSE_IDENTITY')
    assert.equal(existsSync(path.join(dir, 'po-req', `req-${id}.json`)), false)
    assert.equal(existsSync(path.join(dir, 'po-resp', `resp-${id}.json`)), true)
    assert.ok(readdirSync(path.join(dir, 'po-req', 'expired')).some((f) => f === `req-${id}.expired.json`))
  }
})

test('commitPo：身份一致才返回保存结果；身份不符不返回 saved:true', async () => {
  const dir = tmpDir()
  const pad = createPoPadAdapter({ connected: true, ipcDir: dir, requestTimeoutMs: 2000, pollMs: 10 })
  let id = null
  const done = pad.commitPo(ITEM, { po_id: ITEM.po_id, lines: ITEM.lines })
  setTimeout(() => {
    id = firstReqId(dir)
    writeResp(dir, id, {
      ...identity(id, ITEM, 'po_commit'),
      ok: true,
      result: { saved: false, confirm_clicked: true, reason: 'SAVE_CONFIRM_CLICKED_UNVERIFIED_READBACK_REQUIRED' },
    })
  }, 80)
  const r = await done
  assert.equal(r.saved, false)
  assert.equal(r.confirm_clicked, true)
})

test('超时：未领取 req 取消并保留审计（expires_at/时间/是否可能已被领取）', async () => {
  const dir = tmpDir()
  const pad = createPoPadAdapter({ connected: true, ipcDir: dir, requestTimeoutMs: 150, pollMs: 10 })
  await assert.rejects(
    () => pad.commitPo(ITEM, { po_id: ITEM.po_id, lines: ITEM.lines }),
    (e) => /PAD_IPC_TIMEOUT/.test(e.message),
  )
  // 未领取的 req 移出活动队列，避免 PAD 事后执行残留 Save
  assert.equal(readdirSync(path.join(dir, 'po-req')).filter((f) => f.endsWith('.json')).length, 0)
  const expired = readdirSync(path.join(dir, 'po-req', 'expired'))
  assert.ok(expired.some((f) => f.endsWith('.expired.json')))
  const auditFile = expired.find((f) => f.endsWith('.timeout.json'))
  assert.ok(auditFile, '必须保留超时审计')
  const audit = JSON.parse(readFileSync(path.join(dir, 'po-req', 'expired', auditFile), 'utf8'))
  assert.equal(audit.req_present_at_timeout, true)
  assert.equal(audit.claimed_possibly, false)
  assert.ok(audit.expires_at)
  assert.ok(audit.archived_at)
  assert.match(audit.note, /无法撤回/)
})

test('超时：req 已不在（可能已被消费者领取）→ 只保留审计，绝不宣称撤回已领取 Save', async () => {
  const dir = tmpDir()
  const pad = createPoPadAdapter({ connected: true, ipcDir: dir, requestTimeoutMs: 250, pollMs: 10 })
  const pending = pad.commitPo(ITEM, { po_id: ITEM.po_id, lines: ITEM.lines })
  await waitFor(() => readdirSync(path.join(dir, 'po-req')).some((f) => f.startsWith('req-') && f.endsWith('.json')))
  const reqFile = readdirSync(path.join(dir, 'po-req')).find((f) => f.startsWith('req-') && f.endsWith('.json'))
  rmSync(path.join(dir, 'po-req', reqFile), { force: true })
  await assert.rejects(() => pending, (e) => /PAD_IPC_TIMEOUT/.test(e.message))
  const expired = readdirSync(path.join(dir, 'po-req', 'expired'))
  const auditFile = expired.find((f) => f.endsWith('.timeout.json'))
  const audit = JSON.parse(readFileSync(path.join(dir, 'po-req', 'expired', auditFile), 'utf8'))
  assert.equal(audit.req_present_at_timeout, false)
  assert.equal(audit.claimed_possibly, true)
  assert.equal(audit.expired_file, null)
})

test('commitPo：超时抛 PAD_IPC_TIMEOUT（结果不明，由 core 转 needs_review）', async () => {
  const dir = tmpDir()
  const pad = createPoPadAdapter({ connected: true, ipcDir: dir, requestTimeoutMs: 300, pollMs: 20 })
  const msg = await pad.commitPo(ITEM, { po_id: 'PO-123456', lines: ITEM.lines }).then(
    () => { throw new Error('should not resolve') },
    (e) => e.message,
  )
  assert.match(msg, /PAD_IPC_TIMEOUT/)
})
