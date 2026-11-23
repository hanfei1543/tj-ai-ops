// pad-adapter IPC 客户端测试：验证心跳 isReady、req/resp 交互、超时、明确失败。
// readBack（bridge SQL）不在本测试覆盖（需真实 bridge），仅覆盖 IPC 文件队列逻辑。
import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, writeFileSync, readdirSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createPadAdapter } from '../scripts/windows/gr-worker/pad-adapter.mjs'

function tmpDir() {
  return mkdtempSync(path.join(os.tmpdir(), 'pad-ipc-'))
}

function writeRespFor(dir, requestId, body) {
  const respDir = path.join(dir, 'resp')
  writeFileSync(path.join(respDir, `resp-${requestId}.json`), JSON.stringify(body))
}

function firstReqId(dir) {
  const files = readdirSync(path.join(dir, 'req'))
  const f = files.find((x) => x.startsWith('req-') && x.endsWith('.json'))
  assert.ok(f, 'expected a req file to exist')
  return f.replace(/^req-/, '').replace(/\.json$/, '')
}

test('isReady: 无心跳 false；心跳新鲜 true', () => {
  const dir = tmpDir()
  const pad = createPadAdapter({ connected: true, ipcDir: dir })
  assert.strictEqual(pad.isReady(), false)

  const hb = path.join(dir, 'heartbeat.json')
  writeFileSync(hb, JSON.stringify({ updated_at: new Date().toISOString() }))
  assert.strictEqual(pad.isReady(), true)
})

test('isReady: connected=false 恒 false', () => {
  const dir = tmpDir()
  const pad = createPadAdapter({ connected: false, ipcDir: dir })
  const hb = path.join(dir, 'heartbeat.json')
  writeFileSync(hb, JSON.stringify({ updated_at: new Date().toISOString() }))
  assert.strictEqual(pad.isReady(), false)
})

test('saveEntry: 写 req 等 resp，返回 draft', async () => {
  const dir = tmpDir()
  const pad = createPadAdapter({ connected: true, ipcDir: dir, requestTimeoutMs: 3000, pollMs: 20 })
  const task = { task: { id: 't-1' }, scope: { lines: [] } }

  const done = pad.saveEntry(task).then((draft) => draft)
  // 模拟 PAD：等 req 落盘后写 resp
  setTimeout(() => {
    const id = firstReqId(dir)
    writeRespFor(dir, id, { request_id: id, ok: true, result: { draft_id: 'd-1', lines: [] } })
  }, 150)

  const draft = await done
  assert.strictEqual(draft.draft_id, 'd-1')
})

test('commitSave: 明确失败抛 PAD_IPC_*_FAILED', async () => {
  const dir = tmpDir()
  const pad = createPadAdapter({ connected: true, ipcDir: dir, requestTimeoutMs: 3000, pollMs: 20 })
  const task = { task: { id: 't-2' }, scope: { lines: [] } }

  const done = pad.commitSave(task, { draft_id: 'd-1' }).then(
    () => { throw new Error('should not resolve') },
    (e) => e.message,
  )
  setTimeout(() => {
    const id = firstReqId(dir)
    writeRespFor(dir, id, { request_id: id, ok: false, error: 'IRS Save failed' })
  }, 150)

  const msg = await done
  assert.match(msg, /PAD_IPC_commitSave_FAILED/)
  assert.match(msg, /IRS Save failed/)
})

test('commitSave: 超时抛 PAD_IPC_TIMEOUT（结果不明）', async () => {
  const dir = tmpDir()
  const pad = createPadAdapter({ connected: true, ipcDir: dir, requestTimeoutMs: 400, pollMs: 20 })
  const task = { task: { id: 't-3' }, scope: { lines: [] } }

  const msg = await pad.commitSave(task, { draft_id: 'd-1' }).then(
    () => { throw new Error('should not resolve') },
    (e) => e.message,
  )
  assert.match(msg, /PAD_IPC_TIMEOUT/)
})

test('req 文件含 action/task_id/request_id，resp 读后清理', async () => {
  const dir = tmpDir()
  const pad = createPadAdapter({ connected: true, ipcDir: dir, requestTimeoutMs: 3000, pollMs: 20 })
  const task = { task: { id: 't-4' }, scope: { lines: [] } }

  const done = pad.saveEntry(task)
  setTimeout(() => {
    const id = firstReqId(dir)
    // 验证 req 内容
    const req = JSON.parse(readFileSync(path.join(dir, 'req', `req-${id}.json`), 'utf8'))
    assert.strictEqual(req.action, 'saveEntry')
    assert.strictEqual(req.task_id, 't-4')
    writeRespFor(dir, id, { request_id: id, ok: true, result: { draft_id: 'd-9', lines: [] } })
  }, 150)
  await done

  // resp 读后清理：req 和 resp 目录应为空
  assert.strictEqual(readdirSync(path.join(dir, 'req')).length, 0)
  assert.strictEqual(readdirSync(path.join(dir, 'resp')).length, 0)
})

test('readBackPo: 走 post_readback_po 通道，映射 POH_DocNo 为 irs_po_no', async () => {
  const dir = tmpDir()
  const pad = createPadAdapter({ connected: true, ipcDir: dir, bridgeUrl: 'http://mock-bridge' })

  let capturedBody = null
  const origFetch = global.fetch
  global.fetch = async (url, opts) => {
    capturedBody = JSON.parse(opts.body)
    return {
      json: async () => ({
        ok: true,
        sql_result: {
          generated_at: '2026-11-23T00:00:00Z',
          rows: [
            { POH_DocNo: 'PO26000778', POH_Reference: 'PO-000011', POH_ACCTCODE: '4000/C17', POD_ItemNo: '1010001000002', POD_Description: 'desc2', POD_UOM: 'UNIT', POD_Quantity: 1, POD_Price: 19.76 },
            { POH_DocNo: 'PO26000778', POH_Reference: 'PO-000011', POH_ACCTCODE: '4000/C17', POD_ItemNo: '1010001000004', POD_Description: 'desc4', POD_UOM: 'UNIT', POD_Quantity: 1, POD_Price: 12.6 },
          ],
          match: { distinct_doc_nos: ['PO26000778'] },
        },
      }),
    }
  }
  try {
    const task = {
      mapping: { po_ref: 'PO-000011', supplier_code: '4000/C17' },
      scope: { lines: [{ line_id: 'l1', item_code: '1010001000002', uom: 'UNIT', qty: '1', unit_price: '19.76' }] },
    }
    const r = await pad.readBackPo(task)
    assert.deepStrictEqual(capturedBody.args, ['sql', 'post_readback_po', 'PO-000011', '4000/C17', '1'])
    assert.strictEqual(r.bridge_ok, true)
    assert.strictEqual(r.po_ref, 'PO-000011')
    assert.strictEqual(r.irs_po_no, 'PO26000778')
    assert.strictEqual(r.supplier_code, '4000/C17')
    assert.strictEqual(r.lines.length, 1)
    assert.strictEqual(r.lines[0].item_code, '1010001000002')
    assert.strictEqual(r.lines[0].qty, '1')
    assert.strictEqual(r.lines[0].unit_price, '19.76')
    assert.strictEqual(r.lines[0].description, 'desc2')
  } finally {
    global.fetch = origFetch
  }
})

test('readBackPo: 缺 po_ref 抛 PAD_IPC_READBACK_PO_NO_REF', async () => {
  const dir = tmpDir()
  const pad = createPadAdapter({ connected: true, ipcDir: dir, bridgeUrl: 'http://mock-bridge' })
  const msg = await pad.readBackPo({ mapping: {}, scope: { lines: [] } }).then(
    () => { throw new Error('should not resolve') },
    (e) => e.message,
  )
  assert.match(msg, /PAD_IPC_READBACK_PO_NO_REF/)
})
