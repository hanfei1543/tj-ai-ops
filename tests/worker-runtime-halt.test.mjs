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

test('缺口3：PO entry 明确失败（skip_safe=true）不暂停本轮，继续处理下一张', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'tj-po-skip-safe-'))
  try {
    const dirs = queueDirsFrom(path.join(root, 'po'))
    const lockFile = path.join(root, 'desktop.lock')
    let calls = 0
    const opts = {
      dirs: { po: dirs }, lockFile,
      poReader: async () => ({ po_id: 'PO-123456' }),
      poWorker: { processItem: async () => {
        calls++
        return calls === 1
          ? { status: 'needs_review', terminal: true, ok: false, reason: 'entry_uncertain', skip_safe: true }
          : { status: 'verified', terminal: true, ok: true }
      } },
    }
    const runtime = createUnifiedRuntime(opts)
    writeFileSync(path.join(dirs.pending, 'PO-123456.xlsx'), 'fake')
    writeFileSync(path.join(dirs.pending, 'PO-123457.xlsx'), 'fake')
    const r = await runtime.runPo()
    assert.equal(r.stopped, false, '明确失败不应暂停本轮')
    assert.equal(calls, 2, '应继续处理下一张')
    assert.equal(existsSync(`${lockFile}.halt.json`), false, '不应写 halt 文件')
    assert.equal(existsSync(path.join(dirs.review, 'PO-123456.xlsx')), true, '明确失败进 NeedsReview')
    assert.equal(existsSync(path.join(dirs.done, 'PO-123457.xlsx')), true, '后续 verified 进 Done')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('缺口3：PO 结果不明（needs_review 无 skip_safe）仍暂停本轮，不处理下一张', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'tj-po-uncertain-halt-'))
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
    writeFileSync(path.join(dirs.pending, 'PO-123456.xlsx'), 'fake')
    writeFileSync(path.join(dirs.pending, 'PO-123457.xlsx'), 'fake')
    const r = await runtime.runPo()
    assert.equal(r.stopped, true, '结果不明必须暂停本轮')
    assert.equal(calls, 1, '不得处理下一张')
    assert.equal(existsSync(`${lockFile}.halt.json`), true, '应写 halt 文件')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
