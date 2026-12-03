// 统一 Worker Runtime —— 一轮 Run 依次处理 GR 任务（task-*.json）与 PO 队列（*.xlsx）。
//
// 两条分支保持各自独立的语义/状态机，绝不互相包装：
//   * GR：tj.gr.dispatch.v1 信封 → worker-core 七步（claim/save_attempted/saved/verified）。
//   * PO：真实推送 XLSX → po-worker-core（授权/能力/预检/录入/Save Intent/单次 Save/SQL 回查/Website ACK）。
//
// PO 队列目录必须是 **worker 自有**（默认 TJ_PO_QUEUE_DIR 未设置 → 整个 PO 分支禁用），
// 不能直接指向 PAD Auto PO 正在扫描的 PO_Queue\Pending，否则两边会抢文件。
//
// 安全闸（本轮新增）：
//   * 整轮（含 Processing 恢复）持有真实 OS 独占锁（O_EXCL）。锁已存在即 fail-closed，
//     绝不按 mtime 猜测/抢锁；两个 runtime 共用桌面时第二个实例直接失败。
//   * 任一 PO 返回 needs_review（可能已留草稿/保存结果不明）→ 本轮立即停止，
//     不继续处理下一个共用 IRS 界面的文件；GR 侧草稿失败/needs_review 同样阻止 PO 本轮运行。
//   * PO reader 懒加载：import 本模块不再触发 ExcelJS，PO 关闭时旧 GR 机无需 node_modules。
import {
  readFileSync,
  existsSync,
  readdirSync,
  renameSync,
  mkdirSync,
  openSync,
  writeSync,
  fsyncSync,
  closeSync,
  unlinkSync,
} from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const QUEUE_SUBDIRS = ['Pending', 'Processing', 'Done', 'Failed', 'NeedsReview']

// GR 侧一旦出现这些状态，说明草稿/保存结果可能不干净，本轮不得再碰共用 IRS 界面。
const GR_UNSAFE_STATUSES = new Set(['needs_review', 'draft_failed', 'reconcile_failed', 'claim_leased'])

export function ensureQueueDirs(dirs) {
  if (!dirs) return
  for (const d of [dirs.pending, dirs.processing, dirs.done, dirs.failed, dirs.review]) {
    if (d) mkdirSync(d, { recursive: true })
  }
}

export function queueDirsFrom(root) {
  if (!root) return null
  const dirs = { root }
  for (const name of QUEUE_SUBDIRS) {
    dirs[name === 'NeedsReview' ? 'review' : name.toLowerCase()] = path.join(root, name)
  }
  return dirs
}

function commonAncestor(a, b) {
  const pa = path.resolve(a).split(path.sep)
  const pb = path.resolve(b).split(path.sep)
  let i = 0
  while (i < pa.length && i < pb.length && pa[i] === pb[i]) i++
  const joined = pa.slice(0, i).join(path.sep)
  return joined || path.parse(path.resolve(a)).root
}

/**
 * 默认锁文件：放在两个队列根目录的共同父目录（不支持只剩一个根时也放在其父目录）。
 * 这样 GR_Queue 与 PO_Worker_Queue 同属一个 operation 目录时共用一把锁，
 * 任何第二实例（即使只启用其中一条分支）都会撞锁。生产建议用 TJ_WORKER_LOCK_FILE 显式指定。
 */
export function defaultRuntimeLockFile({ grRoot = null, poRoot = null } = {}) {
  const roots = [grRoot, poRoot].filter(Boolean).map((r) => path.resolve(r))
  if (roots.length === 0) return null
  let common = path.dirname(roots[0])
  for (const r of roots.slice(1)) common = commonAncestor(common, path.dirname(r))
  return path.join(common, '.tj-worker.lock')
}

/**
 * 获取整轮独占锁。O_EXCL 创建；已存在直接抛 WORKER_LOCKED（不读 mtime、不抢占、不自动清理）。
 * 崩溃后会留下 stale 锁，必须人工确认没有在飞实例后删除——这是有意的 fail-closed。
 */
export function acquireRuntimeLock(lockFile) {
  if (!lockFile) throw new Error('runtime 独占锁需要 lockFile')
  mkdirSync(path.dirname(lockFile), { recursive: true })
  const token = randomUUID()
  let fd
  try {
    fd = openSync(lockFile, 'wx', 0o600)
  } catch (e) {
    if (e?.code === 'EEXIST') {
      const err = new Error(
        `WORKER_LOCKED: ${lockFile} 已被其他实例持有（不按 mtime 抢锁；确认无在飞实例后人工删除）`,
      )
      err.code = 'WORKER_LOCKED'
      err.lock_file = lockFile
      throw err
    }
    throw e
  }
  try {
    writeSync(fd, JSON.stringify({ pid: process.pid, started_at: new Date().toISOString(), token }) + '\n')
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  let released = false
  return {
    file: lockFile,
    token,
    release() {
      if (released) return
      released = true
      try {
        const current = JSON.parse(readFileSync(lockFile, 'utf8'))
        if (current?.token === token) unlinkSync(lockFile)
      } catch {
        // 锁文件已被外部改动/删除：绝不再删，避免误删他人锁
      }
    },
  }
}

/** 终态路由：只有 verified（GR 的 duplicate 视为已完成）进 Done，其余终态进 NeedsReview。 */
function routeGr(result) {
  if (result.terminal) {
    if (result.status === 'verified' || result.status === 'duplicate_skipped') return 'done'
    return 'review'
  }
  return 'pending'
}

/**
 * PO 路由：duplicate_skipped 必须看 prior_status —— 之前是 needs_review 的重复文件
 * 不能再被搬进 Done（否则人工待办会被静默关掉）。
 */
function routePo(result) {
  if (result.terminal) {
    if (result.status === 'verified') return 'done'
    if (result.status === 'duplicate_skipped' && result.prior_status === 'verified') return 'done'
    return 'review'
  }
  return 'pending'
}

function recover(pendingDir, processingDir, predicate) {
  if (!pendingDir || !processingDir || !existsSync(processingDir)) return []
  const recovered = []
  for (const f of readdirSync(processingDir)) {
    if (!predicate(f)) continue
    renameSync(path.join(processingDir, f), path.join(pendingDir, f))
    recovered.push(f)
  }
  return recovered
}

/**
 * @param {{
 *   grWorker?: { processTask: (envelope: object) => Promise<object> } | null,
 *   poWorker?: { processItem: (item: object) => Promise<object> } | null,
 *   dirs: { gr?: object|null, po?: object|null },
 *   poReader?: (filePath: string) => Promise<object> | null,
 *   lockFile?: string | null,
 *   log?: object,
 * }} opts
 */
export function createUnifiedRuntime({
  grWorker = null,
  poWorker = null,
  dirs = {},
  poReader = null,
  lockFile = null,
  log = console,
} = {}) {
  const grDirs = dirs.gr ?? null
  const poDirs = dirs.po ?? null
  ensureQueueDirs(grDirs)
  ensureQueueDirs(poDirs)
  const resolvedLockFile = lockFile ?? defaultRuntimeLockFile({ grRoot: grDirs?.root, poRoot: poDirs?.root })
  if (!resolvedLockFile && (grWorker || poWorker)) {
    const err = new Error('WORKER_LOCK_REQUIRED: 有实际处理器时必须提供可解析的共享桌面锁路径')
    err.code = 'WORKER_LOCK_REQUIRED'
    throw err
  }
  // 懒加载：只有真正需要读 PO XLSX 时才 import po-queue-reader（→ ExcelJS）。
  const readPo = poReader ?? (async (p) => {
    const mod = await import('./po-queue-reader.mjs')
    return mod.readPoQueueFile(p)
  })

  const isGrFile = (f) => f.startsWith('task-') && f.endsWith('.json')
  const isPoFile = (f) => f.toLowerCase().endsWith('.xlsx') && !f.includes('.part')

  async function withLock(fn) {
    if (!resolvedLockFile) return fn()
    const lock = acquireRuntimeLock(resolvedLockFile)
    const haltFile = `${resolvedLockFile}.halt.json`
    let releaseAllowed = true
    try {
      // 异常暂停属于共用桌面，而非某一轮：常驻下一轮、进程重启均不得绕过。
      // 只认标记存在，不因内容损坏或时间已久自动恢复；需核实真实界面/单据后人工解除。
      if (existsSync(haltFile)) {
        const err = new Error(`WORKER_HALTED: ${haltFile} 存在，须先核对 IRS 界面与单据，禁止自动恢复`)
        err.code = 'WORKER_HALTED'
        throw err
      }
      const result = await fn()
      const stopped = result?.stopped ? result : (result?.gr?.stopped ? result.gr : (result?.po?.stopped ? result.po : null))
      if (stopped) {
        // 暂停标记落盘失败时保留独占锁，避免下一轮在没有标记时继续执行。
        releaseAllowed = false
        const fd = openSync(haltFile, 'wx', 0o600)
        try {
          writeSync(fd, JSON.stringify({ schema: 'tj.worker.halt.v1', reason: stopped.stop_reason ?? 'unsafe_result', at: new Date().toISOString() }) + '\n')
          fsyncSync(fd)
        } finally {
          closeSync(fd)
        }
        releaseAllowed = true
      }
      return result
    } finally {
      if (releaseAllowed) lock.release()
    }
  }

  async function runGrUnlocked() {
    if (!grWorker || !grDirs) return { scanned: 0, recovered: [], processed: [], failed: [], skipped: true, stopped: false }
    const recovered = recover(grDirs.pending, grDirs.processing, isGrFile)
    const files = readdirSync(grDirs.pending).filter(isGrFile).sort()
    const summary = { scanned: files.length, recovered, processed: [], failed: [], stopped: false, stop_reason: null }
    for (const f of files) {
      const src = path.join(grDirs.pending, f)
      const taskId = f.replace(/^task-/, '').replace(/\.json$/, '')
      let envelope
      try {
        envelope = JSON.parse(readFileSync(src, 'utf8'))
      } catch (e) {
        renameSync(src, path.join(grDirs.failed, f))
        summary.failed.push({ task_id: taskId, error: `bad json: ${e.message}` })
        continue
      }
      renameSync(src, path.join(grDirs.processing, f))
      try {
        const result = await grWorker.processTask(envelope)
        renameSync(path.join(grDirs.processing, f), path.join(grDirs[routeGr(result)], f))
        summary.processed.push({ task_id: taskId, ...result })
        // GR 侧 needs_review 均为结果不明（skip_safe 不设 true），此处仅在
        // 未来 GR 也出现「明确失败可跳过」时给 needs_review 留 skip_safe 逃生口。
        if (GR_UNSAFE_STATUSES.has(result?.status) && !(result?.status === 'needs_review' && result.skip_safe === true)) {
          summary.stopped = true
          summary.stop_reason = result.reason ?? result.status
          break
        }
      } catch (e) {
        // 契约/读取异常按原行为进 Failed；GR core 自己的保存不确定会以 needs_review 返回（上面停止）。
        renameSync(path.join(grDirs.processing, f), path.join(grDirs.failed, f))
        summary.failed.push({ task_id: taskId, error: e?.message || String(e), code: e?.code })
        log?.error?.(`[gr] ${taskId}: ${e?.message || e}`)
        // 只有 core 的信封校验错误能证明尚未触达 IRS；其他外泄异常可能发生在保存后落账时。
        if (!String(e?.code ?? '').startsWith('GR_WORKER_')) {
          summary.stopped = true
          summary.stop_reason = 'gr_processor_exception'
          break
        }
      }
    }
    return summary
  }

  async function runPoUnlocked() {
    if (!poWorker || !poDirs) return { scanned: 0, recovered: [], processed: [], failed: [], skipped: true, stopped: false }
    const recovered = recover(poDirs.pending, poDirs.processing, isPoFile)
    const files = readdirSync(poDirs.pending).filter(isPoFile).sort()
    const summary = { scanned: files.length, recovered, processed: [], failed: [], stopped: false, stop_reason: null }
    for (const f of files) {
      const src = path.join(poDirs.pending, f)
      renameSync(src, path.join(poDirs.processing, f))
      let processorStarted = false
      try {
        const item = await readPo(path.join(poDirs.processing, f))
        processorStarted = true
        // 远程重试许可：Pending 下同名 .retry（JSON {xlsx_sha256, reason}），一次性消费。
        const retryFile = path.join(poDirs.pending, f.replace(/\.xlsx$/i, '.retry'))
        let retryAuthorization = null
        if (existsSync(retryFile)) {
          try { retryAuthorization = JSON.parse(readFileSync(retryFile, 'utf8')) } catch { retryAuthorization = null }
          try { unlinkSync(retryFile) } catch {}
        }
        const result = await poWorker.processItem(item, retryAuthorization ? { retryAuthorization } : undefined)
        renameSync(path.join(poDirs.processing, f), path.join(poDirs[routePo(result)], f))
        summary.processed.push({ po_id: item.po_id, ...result })
        // needs_review 分两类：明确失败（skip_safe=true，entry 阶段 draft 空、未留草稿）
        // 本轮可安全跳过继续下一张；其余结果不明（可能已留草稿/已保存）→ 本轮立即停止。
        if (result?.status === 'needs_review' && result.skip_safe !== true) {
          summary.stopped = true
          summary.stop_reason = result.reason ?? result.status
          break
        }
      } catch (e) {
        // 读取/契约校验失败（损坏 XLSX、非法单号、受保护但无法定位等）→ Failed，保留现场不重试
        renameSync(path.join(poDirs.processing, f), path.join(poDirs.failed, f))
        summary.failed.push({ file: f, error: e?.message || String(e), code: e?.code })
        log?.error?.(`[po] ${f}: ${e?.message || e}`)
        if (processorStarted) {
          summary.stopped = true
          summary.stop_reason = 'po_processor_exception'
          break
        }
      }
    }
    return summary
  }

  async function runOnce() {
    return withLock(async () => {
      const gr = await runGrUnlocked()
      if (gr.stopped) {
        return {
          lock_file: resolvedLockFile,
          gr,
          // GR 侧草稿/结果不明时本轮不再启动 PO（共用 IRS 界面）。
          po: { scanned: 0, recovered: [], processed: [], failed: [], skipped: true, stopped: false, reason: 'gr_stopped' },
        }
      }
      const po = await runPoUnlocked()
      return { lock_file: resolvedLockFile, gr, po }
    })
  }

  // 单独调用时也持有整轮锁；runOnce 内部用 unlocked 版本避免嵌套。
  const runGr = () => withLock(() => runGrUnlocked())
  const runPo = () => withLock(() => runPoUnlocked())

  return { runOnce, runGr, runPo, lockFile: resolvedLockFile }
}
