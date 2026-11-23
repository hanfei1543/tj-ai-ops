import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createUnifiedRuntime, queueDirsFrom } from '../scripts/windows/gr-worker/worker-runtime.mjs'

test('处理器已触达后抛错（含保存后账本失败）必须持久暂停且保留下一单', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'tj-exception-halt-'))
  try {
    const po = queueDirsFrom(path.join(root, 'po'))
    const lockFile = path.join(root, 'desktop.lock')
    let calls = 0
    const opts = {
      dirs: { po }, lockFile, poReader: async () => ({ po_id: 'PO-123456' }),
      poWorker: { processItem: async () => { calls++; throw new Error('isolated post-save ledger failure') } },
      log: { error() {} },
    }
    const runtime = createUnifiedRuntime(opts)
    for (const name of ['PO-123456.xlsx', 'PO-123457.xlsx']) writeFileSync(path.join(po.pending, name), 'isolated')
    const first = await runtime.runPo()
    assert.equal(first.stopped, true)
    assert.equal(calls, 1)
    assert.equal(existsSync(path.join(po.pending, 'PO-123457.xlsx')), true)
    await assert.rejects(createUnifiedRuntime(opts).runPo(), (e) => e.code === 'WORKER_HALTED')
    assert.equal(calls, 1)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('存在实际处理器却无法推导锁路径时必须拒绝装配，不得无锁执行', () => {
  assert.throws(() => createUnifiedRuntime({
    dirs: { po: {} }, poWorker: { processItem: async () => ({ status: 'verified' }) },
  }), (e) => e.code === 'WORKER_LOCK_REQUIRED')
})
