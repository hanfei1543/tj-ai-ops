// 跨轮次/重启暂停闸门：只用隔离文件与假处理器，绝不触网或操作 IRS。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createUnifiedRuntime, queueDirsFrom } from '../scripts/windows/gr-worker/worker-runtime.mjs'

test('PO needs_review 后暂停跨轮次和 runtime 重建持续生效，不再碰后续订单', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'tj-persistent-halt-'))
  try {
    const dirs = queueDirsFrom(path.join(root, 'po'))
    const lockFile = path.join(root, 'desktop.lock')
    let calls = 0
    const opts = {
      dirs: { po: dirs }, lockFile,
      poReader: async () => ({ po_id: 'PO-123456' }),
      poWorker: { processItem: async () => {
        calls++
        return { status: 'needs_review', terminal: true, ok: false, reason: 'save_ambiguous' }
      } },
    }
    const runtime = createUnifiedRuntime(opts)
    writeFileSync(path.join(dirs.pending, 'PO-123456.xlsx'), 'isolated fake input')
    writeFileSync(path.join(dirs.pending, 'PO-123457.xlsx'), 'isolated fake input')
    const first = await runtime.runPo()
    assert.equal(first.stopped, true)
    assert.equal(calls, 1)
    await assert.rejects(runtime.runPo(), (e) => e.code === 'WORKER_HALTED')
    const restarted = createUnifiedRuntime(opts)
    await assert.rejects(restarted.runOnce(), (e) => e.code === 'WORKER_HALTED')
    assert.equal(calls, 1)
    assert.equal(existsSync(path.join(dirs.pending, 'PO-123457.xlsx')), true)
    assert.equal(existsSync(`${lockFile}.halt.json`), true)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('GR 草稿异常也暂停下一轮 PO，不因重建 runtime 绕过', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'tj-gr-persistent-halt-'))
  try {
    const gr = queueDirsFrom(path.join(root, 'gr'))
    const po = queueDirsFrom(path.join(root, 'po'))
    const lockFile = path.join(root, 'desktop.lock')
    let poCalls = 0
    const opts = {
      dirs: { gr, po }, lockFile,
      grWorker: { processTask: async () => ({ status: 'draft_failed', terminal: false, ok: false }) },
      poReader: async () => ({ po_id: 'PO-123456' }),
      poWorker: { processItem: async () => { poCalls++; return { status: 'verified', terminal: true } } },
    }
    const runtime = createUnifiedRuntime(opts)
    writeFileSync(path.join(gr.pending, 'task-isolated.json'), '{}')
    writeFileSync(path.join(po.pending, 'PO-123456.xlsx'), 'isolated fake input')
    const first = await runtime.runOnce()
    assert.equal(first.gr.stopped, true)
    assert.equal(first.po.skipped, true)
    await assert.rejects(createUnifiedRuntime(opts).runPo(), (e) => e.code === 'WORKER_HALTED')
    assert.equal(poCalls, 0)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
