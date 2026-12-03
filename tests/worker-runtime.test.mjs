// 统一 runtime 离线集成：同一轮 Run 依次处理 GR task-*.json 与 PO *.xlsx。
// 用真实 XLSX（buildPoLineRows/buildWorkbook）与真实文件移动，不触网、不碰 DB/PAD。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, existsSync, readFileSync, copyFileSync } from 'node:fs'
import realFs from 'node:fs'
import { spawnSync } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildWorkbook } from '../web/src/lib/core/xlsx.js'
import { buildPoLineRows } from '../web/src/lib/core/po-lines.js'
import { createUnifiedRuntime as createRuntime, defaultRuntimeLockFile } from '../scripts/windows/gr-worker/worker-runtime.mjs'
import { createLedger } from '../scripts/windows/gr-worker/ledger.mjs'

const SUB = ['Pending', 'Processing', 'Done', 'Failed', 'NeedsReview']

// 独立测试队列不共享同一个 IRS 桌面；显式隔离锁和持久暂停标记。
function createUnifiedRuntime(opts) {
  const root = opts.dirs?.gr?.root ?? opts.dirs?.po?.root
  return createRuntime({ ...opts, lockFile: opts.lockFile ?? (root ? path.join(root, 'runtime-test.lock') : null) })
}

function mkQueue() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'tj-rt-'))
  const dirs = { root }
  for (const s of SUB) {
    dirs[s.toLowerCase() === 'needsreview' ? 'review' : s.toLowerCase()] = path.join(root, s)
    mkdirSync(path.join(root, s), { recursive: true })
  }
  return dirs
}

async function writePoXlsx(dirs, poId = 'PO-123456', name = `${poId}.xlsx`) {
  const spec = buildPoLineRows(
    { po_id: poId, supplier_code: '4000/C17', supplier_name: 'AMJ' },
    [{ line_no: 1, item_code: '00101', description: 'HINGE', uom: 'UNIT', qty: '2', unit_price: '2.50' }],
  )
  const blob = await buildWorkbook([{ name: 'PO_Lines', columns: spec.columns, rows: spec.rows }])
  const p = path.join(dirs.pending, name)
  writeFileSync(p, Buffer.from(await blob.arrayBuffer()))
  return p
}
function writeGr(dirs, id = 'a5000000-0000-4000-8000-000000000001') {
  const p = path.join(dirs.pending, `task-${id}.json`)
  writeFileSync(p, JSON.stringify({ schema: 'tj.gr.dispatch.v1', mode: 'mock', task: { task_id: id } }))
  return p
}

function grWorker(result = { status: 'verified', terminal: true, ok: true }) {
  const seen = []
  return { seen, processTask: async (env) => { seen.push(env); return { task_id: env.task.task_id, ...result } } }
}
function poWorker(result = { status: 'verified', terminal: true, ok: true }) {
  const seen = []
  return { seen, processItem: async (item) => { seen.push(item); return { task_id: item.task_id, po_id: item.po_id, ...result } } }
}

test('一轮 Run：GR 与 PO 都进入 Done，PO 解析真实 XLSX（sha/明细）', async () => {
  const gr = mkQueue()
  const po = mkQueue()
  const gw = grWorker()
  const pw = poWorker()
  await writePoXlsx(po)
  writeGr(gr)
  const rt = createUnifiedRuntime({ grWorker: gw, poWorker: pw, dirs: { gr, po }, log: { log() {}, error() {} } })
  const s = await rt.runOnce()
  assert.equal(s.gr.processed.length, 1)
  assert.equal(s.po.processed.length, 1)
  assert.equal(readdirSync(gr.done).length, 1)
  assert.equal(readdirSync(po.done).length, 1)
  assert.equal(pw.seen.length, 1)
  assert.equal(pw.seen[0].po_id, 'PO-123456')
  assert.match(pw.seen[0].xlsx_sha256, /^[0-9a-f]{64}$/)
  assert.equal(pw.seen[0].lines[0].item_code, '00101')
})

test('PO 非终态(waiting_capability) → 放回 Pending；needs_review → NeedsReview；duplicate 按 prior_status 路由', async () => {
  // 每项独立桌面/队列，不能跨过 needs_review 暂停复用上一个场景。
  for (const [result, target] of [
    [{ status: 'waiting_capability', terminal: false, ok: true }, 'pending'],
    [{ status: 'needs_review', terminal: true, ok: false }, 'review'],
    [{ status: 'duplicate_skipped', terminal: true, ok: false, prior_status: 'needs_review' }, 'review'],
    [{ status: 'duplicate_skipped', terminal: true, ok: true, prior_status: 'verified' }, 'done'],
  ]) {
    const gr = mkQueue()
    const po = mkQueue()
    await writePoXlsx(po)
    const s = await createUnifiedRuntime({ grWorker: null, poWorker: poWorker(result), dirs: { gr, po }, log: { log() {}, error() {} } }).runOnce()
    assert.equal(s.po.processed[0].status, result.status)
    assert.equal(existsSync(path.join(po[target], 'PO-123456.xlsx')), true)
  }
})

test('重试许可侧车：Pending 下 PO-xxx.retry 传给 processItem 并一次性删除；无侧车不传', async () => {
  const gr = mkQueue()
  const po = mkQueue()
  await writePoXlsx(po)
  writeFileSync(path.join(po.pending, 'PO-123456.retry'), JSON.stringify({ xlsx_sha256: 'ab'.repeat(32), reason: 'test' }))
  const seenOpts = []
  const pw = { processItem: async (item, opts) => { seenOpts.push(opts); return { task_id: item.task_id, po_id: item.po_id, status: 'verified', terminal: true, ok: true } } }
  await createUnifiedRuntime({ grWorker: null, poWorker: pw, dirs: { gr, po }, log: { log() {}, error() {} } }).runOnce()
  assert.equal(seenOpts[0].retryAuthorization.reason, 'test')
  assert.equal(existsSync(path.join(po.pending, 'PO-123456.retry')), false)
  await writePoXlsx(po)
  await createUnifiedRuntime({ grWorker: null, poWorker: pw, dirs: { gr, po }, log: { log() {}, error() {} } }).runOnce()
  assert.equal(seenOpts[1], undefined)
})

test('损坏/非法 PO 文件 → Failed（不重复重试）；PO 分支未启用时文件原样不动', async () => {
  const gr = mkQueue()
  const po = mkQueue()
  writeFileSync(path.join(po.pending, 'not-a-po.xlsx'), 'garbage')
  const rt = createUnifiedRuntime({ grWorker: null, poWorker: poWorker(), dirs: { gr, po }, log: { log() {}, error() {} } })
  const s = await rt.runOnce()
  assert.equal(s.po.failed.length, 1)
  assert.equal(readdirSync(po.failed).length, 1)

  const po2 = mkQueue()
  await writePoXlsx(po2)
  const s2 = await createUnifiedRuntime({ grWorker: null, poWorker: null, dirs: { gr, po: po2 }, log: { log() {}, error() {} } }).runOnce()
  assert.equal(s2.po.skipped, true)
  assert.equal(readdirSync(po2.pending).length, 1)
})

test('启动恢复：Processing 残留的 GR/PO 文件放回 Pending 并在同一轮处理', async () => {
  const gr = mkQueue()
  const po = mkQueue()
  writeFileSync(path.join(gr.processing, 'task-a5000000-0000-4000-8000-000000000001.json'), JSON.stringify({ task: { task_id: 'a5000000-0000-4000-8000-000000000001' } }))
  const poFile = await writePoXlsx(po)
  writeFileSync(path.join(po.processing, path.basename(poFile)), readFileSync(poFile))
  const rt = createUnifiedRuntime({ grWorker: grWorker(), poWorker: poWorker(), dirs: { gr, po }, log: { log() {}, error() {} } })
  const s = await rt.runOnce()
  assert.equal(s.gr.recovered.length, 1)
  assert.equal(s.po.recovered.length, 1)
  assert.equal(readdirSync(gr.done).length, 1)
  assert.equal(readdirSync(po.done).length, 1)
})

test('GR 处理器抛契约错误 → Failed（保持原行为），且不影响同一轮 PO', async () => {
  const gr = mkQueue()
  const po = mkQueue()
  writeGr(gr)
  await writePoXlsx(po)
  const badGr = { processTask: async () => { const e = new Error('bad sha'); e.code = 'GR_WORKER_HASH_MISMATCH'; throw e } }
  const s = await createUnifiedRuntime({ grWorker: badGr, poWorker: poWorker(), dirs: { gr, po }, log: { log() {}, error() {} } }).runOnce()
  assert.equal(s.gr.failed.length, 1)
  assert.equal(readdirSync(gr.failed).length, 1)
  assert.equal(s.po.processed.length, 1)
  assert.equal(readdirSync(po.done).length, 1)
})

// 端到端离线集成：真实 po-worker-core + 真实 XLSX + 假 PAD/ACK/回查 → Done + ACK 身份正确。
async function waitFor(fn, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (fn()) return
    await new Promise((r) => setTimeout(r, 10))
  }
  throw new Error('waitFor timeout')
}

test('默认锁路径：GR+PO / 仅 GR / 仅 PO 共用同一 operation 锁（跨分支第二实例被拒）', () => {
  const op = mkdtempSync(path.join(os.tmpdir(), 'tj-op-'))
  const grRoot = path.join(op, 'GR_Queue')
  const poRoot = path.join(op, 'PO_Worker_Queue')
  const expected = path.join(op, '.tj-worker.lock')
  assert.equal(defaultRuntimeLockFile({ grRoot, poRoot }), expected)
  assert.equal(defaultRuntimeLockFile({ grRoot }), expected)
  assert.equal(defaultRuntimeLockFile({ poRoot }), expected)
})

test('锁已存在即 fail-closed：不按 mtime 自动清锁/抢锁', async () => {
  const gr = mkQueue()
  const po = mkQueue()
  const lockDir = mkdtempSync(path.join(os.tmpdir(), 'tj-lock-'))
  const lockFile = path.join(lockDir, 'worker.lock')
  // 模拟崩溃残留的旧锁（mtime 很旧）
  writeFileSync(lockFile, JSON.stringify({ pid: 999999, started_at: '2020-01-01T00:00:00Z', token: 'stale' }))
  const old = new Date('2020-01-01T00:00:00Z')
  realFs.utimesSync(lockFile, old, old)
  const rt = createUnifiedRuntime({ grWorker: null, poWorker: poWorker(), dirs: { gr, po }, lockFile, log: { log() {}, error() {} } })
  const err = await rt.runOnce().then(() => null, (e) => e)
  assert.equal(err?.code, 'WORKER_LOCKED')
  assert.equal(existsSync(lockFile), true, 'stale 锁必须保留，人工确认后清理')
})

test('runtime 独占锁：第一实例持锁期间第二实例 fail-closed，不恢复/不处理在飞文件', async () => {
  const gr = mkQueue()
  const po = mkQueue()
  const lockDir = mkdtempSync(path.join(os.tmpdir(), 'tj-lock-'))
  const lockFile = path.join(lockDir, 'worker.lock')
  await writePoXlsx(po)
  let calls1 = 0
  let calls2 = 0
  let release
  const gate = new Promise((r) => { release = r })
  const slow = {
    processItem: async (item) => {
      calls1++
      await gate
      return { task_id: item.task_id, po_id: item.po_id, status: 'verified', terminal: true, ok: true }
    },
  }
  const other = {
    processItem: async (item) => {
      calls2++
      return { task_id: item.task_id, po_id: item.po_id, status: 'verified', terminal: true, ok: true }
    },
  }
  const rt1 = createUnifiedRuntime({ grWorker: null, poWorker: slow, dirs: { gr, po }, lockFile, log: { log() {}, error() {} } })
  const p1 = rt1.runOnce()
  await waitFor(() => existsSync(lockFile) && existsSync(path.join(po.processing, 'PO-123456.xlsx')))
  const err = await createUnifiedRuntime({ grWorker: null, poWorker: other, dirs: { gr, po }, lockFile, log: { log() {}, error() {} } })
    .runOnce()
    .then(() => null, (e) => e)
  assert.ok(err, '第二实例必须失败')
  assert.equal(err.code, 'WORKER_LOCKED')
  assert.equal(calls2, 0)
  release()
  const s1 = await p1
  assert.equal(s1.po.processed.length, 1)
  assert.equal(calls1, 1)
  assert.equal(existsSync(path.join(po.done, 'PO-123456.xlsx')), true)
  assert.equal(existsSync(lockFile), false, '本轮结束后必须释放锁')
})

test('双 runtime / 双 ledger（真实文件）：锁阻止第二实例，Save 只发生一次，账本不重复', async () => {
  const gr = mkQueue()
  const po = mkQueue()
  const lockDir = mkdtempSync(path.join(os.tmpdir(), 'tj-lock-'))
  const lockFile = path.join(lockDir, 'worker.lock')
  const ledgerFile = path.join(po.root, 'po-ledger.jsonl')
  const ledger1 = createLedger({ file: ledgerFile })
  const ledger2 = createLedger({ file: ledgerFile })
  await writePoXlsx(po)
  let saves = 0
  let release
  const gate = new Promise((r) => { release = r })
  const mkWorker = (ledger) => ({
    processItem: async (item) => {
      await gate
      saves++
      ledger.record({ task_id: item.task_id ?? `po:${item.po_id}`, payload_sha256: item.xlsx_sha256, phase: 'commit', status: 'committed', terminal: false })
      return { task_id: item.task_id, po_id: item.po_id, status: 'verified', terminal: true, ok: true }
    },
  })
  const rt1 = createUnifiedRuntime({ grWorker: null, poWorker: mkWorker(ledger1), dirs: { gr, po }, lockFile, log: { log() {}, error() {} } })
  const p1 = rt1.runOnce()
  await waitFor(() => existsSync(lockFile) && existsSync(path.join(po.processing, 'PO-123456.xlsx')))
  const err = await createUnifiedRuntime({ grWorker: null, poWorker: mkWorker(ledger2), dirs: { gr, po }, lockFile, log: { log() {}, error() {} } })
    .runOnce()
    .then(() => null, (e) => e)
  assert.equal(err?.code, 'WORKER_LOCKED')
  release()
  await p1
  assert.equal(saves, 1)
  const lines = readFileSync(ledgerFile, 'utf8').split(/\r?\n/).filter(Boolean)
  assert.equal(lines.length, 1)
})

test('runtime 在 PO needs_review(save_ambiguous) 后停止本轮，不处理下一个共用 IRS 界面的文件', async () => {
  const gr = mkQueue()
  const po = mkQueue()
  await writePoXlsx(po, 'PO-123456')
  await writePoXlsx(po, 'PO-654321')
  const calls = []
  const worker = {
    processItem: async (item) => {
      calls.push(item.po_id)
      if (item.po_id === 'PO-123456') {
        return { task_id: item.task_id, po_id: item.po_id, status: 'needs_review', terminal: true, ok: false, reason: 'save_ambiguous' }
      }
      return { task_id: item.task_id, po_id: item.po_id, status: 'verified', terminal: true, ok: true }
    },
  }
  const s = await createUnifiedRuntime({ grWorker: null, poWorker: worker, dirs: { gr, po }, log: { log() {}, error() {} } }).runOnce()
  assert.deepEqual(calls, ['PO-123456'])
  assert.equal(s.po.stopped, true)
  assert.equal(s.po.stop_reason, 'save_ambiguous')
  assert.equal(existsSync(path.join(po.pending, 'PO-654321.xlsx')), true, '剩余文件必须留在 Pending')
})

test('runtime 在 GR 草稿/结果不明后停止本轮并跳过 PO（共用 IRS 界面不允许继续）', async () => {
  const gr = mkQueue()
  const po = mkQueue()
  writeGr(gr, 'a5000000-0000-4000-8000-000000000002')
  await writePoXlsx(po)
  let poCalls = 0
  const badGr = { processTask: async () => ({ task_id: 'a5000000-0000-4000-8000-000000000002', status: 'needs_review', terminal: true, ok: false }) }
  const poW = { processItem: async (item) => { poCalls++; return { task_id: item.task_id, status: 'verified', terminal: true, ok: true } } }
  const s = await createUnifiedRuntime({ grWorker: badGr, poWorker: poW, dirs: { gr, po }, log: { log() {}, error() {} } }).runOnce()
  assert.equal(s.gr.stopped, true)
  assert.equal(poCalls, 0)
  assert.equal(s.po.skipped, true)
  assert.equal(s.po.reason, 'gr_stopped')
  assert.equal(existsSync(path.join(po.pending, 'PO-123456.xlsx')), true)
})

test('PO reader 懒加载：最小目录（无 node_modules/exceljs/po-reader）也能加载 runtime 并空跑', () => {
  const runtimeSrc = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'windows', 'gr-worker', 'worker-runtime.mjs')
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tj-runtime-min-'))
  copyFileSync(runtimeSrc, path.join(dir, 'worker-runtime.mjs'))
  const script = path.join(dir, 'probe.mjs')
  writeFileSync(script, `
import { createUnifiedRuntime } from './worker-runtime.mjs'
const s = await createUnifiedRuntime({ dirs: { gr: null, po: null }, log: { log() {}, error() {} } }).runOnce()
console.log(JSON.stringify({ ok: true, gr: s.gr.skipped, po: s.po.skipped }))
`)
  const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8', env: { ...process.env, NODE_PATH: '' } })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /"ok":true/)
  assert.match(r.stdout, /"po":true/)
})

test('离线端到端：真实 PO core 处理真实 XLSX，能力就绪时产出 ACK 并 verified', async () => {
  const { createPoWorker } = await import('../scripts/windows/gr-worker/po-worker-core.mjs')
  const { createLedger } = await import('../scripts/windows/gr-worker/ledger.mjs')
  const gr = mkQueue()
  const po = mkQueue()
  await writePoXlsx(po)
  const ledger = createLedger({})
  const acks = []
  const itemShape = (it) => ({
    ...it,
    lines: it.lines.map((l) => ({ line_id: null, line_no: l.line_no, item_code: l.item_code, description: l.description, uom: l.uom, qty: l.qty, unit_price: l.unit_price })),
  })
  const poW = createPoWorker({
    padPo: {
      isReady: () => true,
      enterPo: async (it) => ({ po_id: it.po_id, supplier_code: it.supplier_code, lines: it.lines }),
      commitPo: async () => ({ saved: true }),
    },
    readBackPo: Object.assign(
      async (it, opts = {}) => {
        if (opts.purpose === 'preexistence') {
          return { bridge_ok: true, po_ref: null, irs_po_no: null, doc_nos: [], row_count: 0, supplier_code: null, lines: [] }
        }
        return {
          bridge_ok: true,
          po_ref: it.po_id,
          irs_po_no: 'PO26000778',
          supplier_code: it.supplier_code,
          doc_nos: ['PO26000778'],
          row_count: 1,
          lines: it.lines.map((l) => ({
            item_code: l.item_code,
            uom: l.uom,
            qty: l.qty,
            unit_price: l.unit_price,
            doc_no: 'PO26000778',
            po_ref: it.po_id,
            acct_code: it.supplier_code,
          })),
        }
      },
      { isReady: async () => true },
    ),
    ack: {
      isReady: async () => true,
      send: async (p) => {
        acks.push(p)
        return { accepted: true, replayed: false, rejected: false, state: 'accepted', po_id: p.po_id, irs_po_number: p.irs_po_number }
      },
    },
    mappingAck: { isReady: async () => true, send: async () => ({ ok: true }) },
    preflight: {
      check: async (it) => ({ ok: true, intent: { id: 'i1', po_id: it.po_id, xlsx_sha256: it.xlsx_sha256, state: 'delivered' } }),
    },
    ledger,
    allowReal: true,
    log: { log() {}, error() {} },
  })
  const s = await createUnifiedRuntime({ grWorker: null, poWorker: poW, dirs: { gr, po }, log: { log() {}, error() {} } }).runOnce()
  assert.equal(s.po.processed[0].status, 'verified')
  assert.equal(readdirSync(po.done).length, 1)
  assert.equal(acks.length, 1)
  assert.equal(acks[0].schema, 'TJ_WINDOWS_PO_QUEUE_DONE_ACK_V1')
  assert.equal(acks[0].irs_po_number, 'PO26000778')
  assert.match(acks[0].event_id, /^tj\.po\.queue\.done\.v1\.[0-9a-f]{64}$/)
  assert.equal(ledger.get('po:PO-123456').status, 'verified')
  assert.equal(ledger.get('po:PO-123456').terminal, true)
})
