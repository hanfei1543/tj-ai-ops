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
