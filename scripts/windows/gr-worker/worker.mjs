#!/usr/bin/env node
// Windows GR Worker 入口 —— 装配真实依赖（本地文件系统 + Supabase Auth RPC + PAD 适配器 + JSONL 账本）。
// 在 Windows 目标机运行：node worker.mjs [--once | --loop] [--env <file>]
//
// 依赖（凭据只经 .env 环境文件，绝不硬编码、绝不进日志）：
//   TJ_SUPABASE_URL / TJ_SUPABASE_ANON_KEY       Supabase 连接
//   TJ_GR_EXECUTOR_EMAIL / TJ_GR_EXECUTOR_PASSWORD  executor 成员的 Supabase Auth 登录（用于 claim/result）
//   TJ_GR_QUEUE_DIR                              本地 GR Queue 根（含 Pending/Processing/Done/Failed/NeedsReview）
//   TJ_GR_LEDGER_FILE                            本地 JSONL 事件账本（默认 <queue>/ledger.jsonl）
//   TJ_GR_PAD_CONNECTED                          PAD 环境开关（只表示已配置，不等于真实接口就绪）
//   TJ_GR_ALLOW_REAL                             是否放行 mode=real 任务（默认 false；真实 IRS 授权前保持 false）
//   TJ_GR_RPC_TIMEOUT_MS                         RPC 超时（毫秒，默认 30000）
//
// 安全边界：
//   * 只处理 Pending 下 task-*.json；信封/契约/SHA 校验失败 → 移入 Failed（不 claim）。
//   * PAD 未就绪（pad.isReady()=false）→ 不 claim，留 Pending，账本记 waiting_pad。
//   * 实际 Save 前回报 save_attempted；保存超时/结果不明 → needs_review，绝不重试。
//   * 不触发真实 IRS Save/Post（那是 PAD 适配器接入并授权后的职责）。
import { readFileSync, existsSync, writeFileSync, mkdirSync, openSync, closeSync, writeSync, fsyncSync, unlinkSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createWorker, WorkerError, WORKER_VERSION } from './worker-core.mjs'
import { createPadAdapter, probePoReadbackChannel } from './pad-adapter.mjs'
import { createLedger } from './ledger.mjs'
import { createPoLedger } from './po-ledger.mjs'
import { createIrsSessionGate } from './irs-session-gate.mjs'
import { createIrsKeeper } from './irs-keeper.mjs'
import { createWindowReset } from './irs-window-reset.mjs'
import { createPoWorker, poItemToReadbackTask, isPoRealAuthorized } from './po-worker-core.mjs'
import { createPoPadAdapter } from './po-pad-adapter.mjs'
import { createPoAckAdapter } from './po-ack-adapter.mjs'
import { createPoPreflightAdapter } from './po-preflight-adapter.mjs'
import { createUnifiedRuntime, queueDirsFrom } from './worker-runtime.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))

function loadEnv(file) {
  const env = {}
  const p = file || path.join(HERE, '.env')
  if (!existsSync(p)) return env
  for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)
    if (m) env[m[1]] = m[2]
  }
  return env
}

function parseArgs(argv) {
  const args = { loop: false }
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--once') args.once = true
    else if (a === '--loop') args.loop = true
    else if (a === '--env') args.env = argv[++i]
    else if (a === '--help' || a === '-h') args.help = true
    else throw new Error(`未知参数：${a}`)
  }
  return args
}

async function main() {
  const args = parseArgs(process.argv)
  if (args.help) {
    console.log('usage: node worker.mjs [--once|--loop] [--env <file>]')
    return
  }
  const env = loadEnv(args.env)
  const url = env.TJ_SUPABASE_URL
  const anon = env.TJ_SUPABASE_ANON_KEY
  const email = env.TJ_GR_EXECUTOR_EMAIL
  const password = env.TJ_GR_EXECUTOR_PASSWORD
  const queueRoot = env.TJ_GR_QUEUE_DIR
  if (!url || !anon || !email || !password || !queueRoot) {
    throw new Error('缺 TJ_SUPABASE_URL / TJ_SUPABASE_ANON_KEY / TJ_GR_EXECUTOR_EMAIL / TJ_GR_EXECUTOR_PASSWORD / TJ_GR_QUEUE_DIR')
  }
  // 所有共用同一 IRS 桌面的 GR-only/PO-only/统一实例都必须配置同一个绝对锁路径。
  if (!env.TJ_WORKER_LOCK_FILE || !path.isAbsolute(env.TJ_WORKER_LOCK_FILE)) {
    throw new Error('TJ_WORKER_LOCK_FILE 必须显式配置为该 IRS 桌面统一使用的绝对路径')
  }
  const grDirs = queueDirsFrom(queueRoot)
  const ledgerFile = env.TJ_GR_LEDGER_FILE || path.join(queueRoot, 'ledger.jsonl')

  const ledger = createLedger({ file: ledgerFile })

  // —— Supabase Auth + RPC（原生 fetch，无第三方依赖）——
  // HTTP 200 不等于业务成功：业务拒绝由 DB 以 {rejected:true,code} 返回；HTTP 异常/超时/401 抛 WorkerError。
  const RPC_TIMEOUT_MS = Number(env.TJ_GR_RPC_TIMEOUT_MS || 30000)
  let accessToken = null
  let tokenExpiresAt = 0 // 毫秒时间戳（JWT exp）；0 = 未知
  function parseJwtExp(token) {
    try {
      const payload = token.split('.')[1]
      const json = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
      return typeof json.exp === 'number' ? json.exp * 1000 : 0
    } catch {
      return 0
    }
  }
  async function ensureToken() {
    // token 未过期且距过期 >60 秒直接复用；否则重登——根治长驻进程 token 静默过期后首次 RPC 才 401 杀单。
    if (accessToken && tokenExpiresAt > Date.now() + 60000) return accessToken
    accessToken = null
    tokenExpiresAt = 0
    const controller = new AbortController()
    const t = setTimeout(() => controller.abort(), RPC_TIMEOUT_MS)
    let r
    try {
      r = await fetch(`${url}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: anon },
        body: JSON.stringify({ email, password }),
        signal: controller.signal,
      })
    } catch (e) {
      throw new WorkerError('GR_RPC_AUTH', `Supabase 登录失败（网络/超时）：${e?.message || e}`)
    } finally {
      clearTimeout(t)
    }
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.access_token) throw new WorkerError('GR_RPC_AUTH', `Supabase 登录失败: HTTP ${r.status}`)
    accessToken = j.access_token
    tokenExpiresAt = parseJwtExp(accessToken)
    return accessToken
  }

  async function rpcCall(pAction, pData, _isRetry = false) {
    const token = await ensureToken()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), RPC_TIMEOUT_MS)
    try {
      const r = await fetch(`${url}/rest/v1/rpc/tj_gr_api`, {
        method: 'POST',
        headers: {
          apikey: ***
          Authorization: *** ${token}`,
          'Content-Type': 'application/json',
          'Content-Profile': 'tj_preview',
        },
        body: JSON.stringify({ p_action: pAction, p_data: pData }),
        signal: controller.signal,
      })
      const text = await r.text()
      let body = null
      try { body = text ? JSON.parse(text) : null } catch { body = { raw: String(text).slice(0, 500) } }
      if (r.status === 401) {
        accessToken = null // token 失效，清缓存
        tokenExpiresAt = 0
        if (!_isRetry) {
          // 401 在 HTTP 认证层，业务未执行，重登后重试一次是安全的（幂等），不会重复入账。
          return rpcCall(pAction, pData, true)
        }
        throw new WorkerError('GR_RPC_AUTH', 'Supabase token 过期（401），重登后仍 401，已清除缓存待人工核对')
      }
      if (!r.ok) {
        // PostgREST 抛业务异常（GR_*）或 HTTP 错误 → 不得继续推进状态
        const msg = typeof body?.message === 'string' ? body.message : (body?.raw || `RPC HTTP ${r.status}`)
        throw new WorkerError('GR_RPC_REJECTED', `${pAction} RPC 异常: ${msg}`)
      }
      return body
    } catch (e) {
      if (e?.name === 'AbortError') throw new WorkerError('GR_RPC_TIMEOUT', `${pAction} RPC 超时`)
      if (e instanceof WorkerError) throw e
      throw new WorkerError('GR_RPC_ERROR', `${pAction} RPC 错误: ${e?.message || e}`)
    } finally {
      clearTimeout(timer)
    }
  }

  const rpc = {
    claim: (taskId) => rpcCall('task_claim', { task_id: taskId }),
    result: (args) => rpcCall('task_result', args),
  }
  const pad = createPadAdapter({
    connected: env.TJ_GR_PAD_CONNECTED === 'true',
    ipcDir: env.TJ_GR_PAD_IPC_DIR,
    requestTimeoutMs: Number(env.TJ_GR_PAD_REQUEST_TIMEOUT_MS || 120000),
    heartbeatMaxAgeMs: Number(env.TJ_GR_PAD_HEARTBEAT_MAX_AGE_MS || 300000),
    pollMs: Number(env.TJ_GR_PAD_POLL_MS || 500),
    bridgeUrl: env.TJ_GR_BRIDGE_URL || 'http://127.0.0.1:9000',
  })
  const allowReal = env.TJ_GR_ALLOW_REAL === 'true'
  // IRS 登录账户检测：默认强制（true）。非 BOTP 不领取，绝不干扰店员正常使用。
  const requireBotpAccount = env.TJ_GR_REQUIRE_BOTP_ACCOUNT !== 'false'
  const accountCheck = createIrsSessionGate({ env, bridgeUrl: env.TJ_GR_BRIDGE_URL || 'http://127.0.0.1:9000' })
  console.log('[irs-session-gate]', accountCheck.summary())
  const grWorker = createWorker({ rpc, pad: { ...pad, isBotpLoggedIn: accountCheck }, ledger, allowReal, requireBotpAccount, log: console })

  // —— PO 分支：默认关闭；只有显式配置 worker 自有队列目录才装配 ——
  // 不能指向 PAD Auto PO 正在扫描的 PO_Queue\Pending（两边会抢文件）。
  const poQueueRoot = env.TJ_PO_QUEUE_DIR || null
  const poDirs = poQueueRoot ? queueDirsFrom(poQueueRoot) : null
  let poWorker = null
  if (poDirs) {
    // PO 使用独立严格账本（fsync + hash 链 + head 锚），绝不复用 GR 账本契约。
    const poLedger = createPoLedger({
      file: env.TJ_PO_LEDGER_FILE || path.join(poQueueRoot, 'ledger.jsonl'),
    })
    const poPad = createPoPadAdapter({
      connected: env.TJ_PO_PAD_CONNECTED === 'true',
      ipcDir: env.TJ_PO_PAD_IPC_DIR || env.TJ_GR_PAD_IPC_DIR,
      requestTimeoutMs: Number(env.TJ_PO_PAD_REQUEST_TIMEOUT_MS || 120000),
      heartbeatMaxAgeMs: Number(env.TJ_PO_PAD_HEARTBEAT_MAX_AGE_MS || 300000),
      pollMs: Number(env.TJ_PO_PAD_POLL_MS || 500),
    })
    const poAck = createPoAckAdapter({
      url,
      anonKey: anon,
      email: env.TJ_PO_ACK_EMAIL,
      password: env.TJ_PO_ACK_PASSWORD,
      rpcName: env.TJ_PO_ACK_RPC || 'tj_po_ack_ingest',
      timeoutMs: Number(env.TJ_PO_ACK_TIMEOUT_MS || 30000),
    })
    // 本单投递意图预检（只读）：delivered + 精确 xlsx_sha256，缺失/不符禁止录入/Save。
    const poPreflight = createPoPreflightAdapter({
      url,
      anonKey: anon,
      email: env.TJ_PO_ACK_EMAIL,
      password: env.TJ_PO_ACK_PASSWORD,
      timeoutMs: Number(env.TJ_PO_PREFLIGHT_TIMEOUT_MS || 30000),
    })
    // 回查通道能力也必须在 Save 之前证实：一次只读探测（不存在引用），
    // 结果缓存 60 秒；通道未部署/桥不可达 → 不进入录入/保存。
    let readbackProbe = { at: 0, ok: false }
    const readBackPo = (item) => pad.readBackPo(poItemToReadbackTask(item))
    readBackPo.isReady = async () => {
      if (Date.now() - readbackProbe.at < 60000) return readbackProbe.ok
      const ok = await probePoReadbackChannel({
        bridgeUrl: env.TJ_GR_BRIDGE_URL || 'http://127.0.0.1:9000',
        timeoutMs: Number(env.TJ_PO_READBACK_TIMEOUT_MS || 5000),
      })
      readbackProbe = { at: Date.now(), ok }
      return ok
    }
    // mapping 回写（po_mapping_ack）：走 GR 的 tj_gr_api 通道（executor 账号）。
    // isReady 探测 session.can.po_mapping_ack，确认 RPC 已部署才放行 PO 处理。
    let mappingAckProbe = { at: 0, ok: false }
    const mappingAck = {
      isReady: async () => {
        if (Date.now() - mappingAckProbe.at < 60000) return mappingAckProbe.ok
        try {
          const s = await rpcCall('session', {})
          mappingAckProbe = { at: Date.now(), ok: s?.can?.po_mapping_ack === true }
        } catch {
          mappingAckProbe = { at: Date.now(), ok: false }
        }
        return mappingAckProbe.ok
      },
      send: (payload) => rpcCall('po_mapping_ack', payload),
    }
    poWorker = createPoWorker({
      padPo: poPad,
      readBackPo,
      ack: { isReady: () => poAck.isReady(), send: (payload) => poAck.send(payload) },
      mappingAck,
      preflight: { check: (item) => poPreflight.check(item) },
      // 与 GR 同一开关：默认强制只在 IRS 登录 BOTP 时录 PO（TJ_GR_REQUIRE_BOTP_ACCOUNT=false 才跳过）。
      accountCheck: requireBotpAccount ? accountCheck : null,
      ledger: poLedger,
      // 显式授权：能力就绪不等于授权；默认 false，只有 TJ_PO_ALLOW_REAL 字面量 'true' 才允许录入/保存。
      allowReal: isPoRealAuthorized(env),
      log: console,
    })
  }

  // —— IRS 看护 + 运行窗开场重置（v20）——
  // 账号判定只走 session gate（不截图识字）；关 IRS / 重开 / 登录 BOTP 只在 irs-window-reset 里发生。
  const bridgeUrl = env.TJ_GR_BRIDGE_URL || 'http://127.0.0.1:9000'
  const keeper = createIrsKeeper({
    bridgeUrl,
    exeCacheFile: path.join(HERE, '..', '..', '..', 'logs', 'irs-exe-path.txt'),
    autologin: false, // 启动/登录交给 irs-window-reset；看护只负责保持全屏
    isBotp: () => accountCheck(),
    log: console,
  })
  // 「没有在跑的任务」判据：两条分支的 Processing 都为空。runtime 顺序执行，看到非空即说明
  // 有单被 claim 过还没走完；判不出来一律按「忙」→ 收尾不关 IRS（宁可不关）。
  const queueIdle = async () => {
    try {
      for (const d of [grDirs?.processing, poDirs?.processing].filter(Boolean)) {
        if (existsSync(d) && readdirSync(d).length > 0) return false
      }
      return true
    } catch { return false }
  }
  const windowReset = createWindowReset({ env, bridgeUrl, gate: accountCheck, keeper, isIdle: queueIdle, log: console })
  console.log('[irs-window-reset]', windowReset.summary())
  // 启动时打一行当前相位（按机器本地时钟算），部署后读日志即可证明窗口判定生效、跨午夜没错。
  console.log('[irs-window-reset] startup', JSON.stringify(windowReset.windowPlan()))

  const runtime = createUnifiedRuntime({
    grWorker,
    poWorker,
    dirs: { gr: grDirs, po: poDirs },
    // 整轮独占锁：默认按 GR/PO 队列根的共同父目录推导；生产建议显式指定。
    lockFile: env.TJ_WORKER_LOCK_FILE || undefined,
    log: console,
  })

  if (args.once || !args.loop) {
    const summary = await runtime.runOnce()
    const stopped = summary.gr?.stopped || summary.po?.stopped
    console.log(JSON.stringify({ ok: !stopped, worker_version: WORKER_VERSION, ...summary }, null, 2))
    if (stopped) process.exitCode = 1
    return
  }
  // 常驻单实例守卫：--loop 进程在启动时独占一个 loop 锁（O_EXCL），持锁到进程退出。
  // 只有「进程级」互斥才能挡住 watchdog/手动启动/双计划任务同时拉起两个常驻实例；
  // 仅靠每轮 runtime 锁不够——两个常驻实例会轮流拿轮锁，各自把同一张单当「崩溃恢复」再处理一次。
  // 崩溃留下的 stale 锁按 PID 存活判断：PID 已死才清理并接管，绝不做 mtime 猜测。
  const loopLockFile = path.join(HERE, '..', '..', '..', 'logs', 'worker.loop.lock')
  let loopLockHeld = false
  function acquireLoopLock() {
    mkdirSync(path.dirname(loopLockFile), { recursive: true })
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const fd = openSync(loopLockFile, 'wx', 0o600)
        try {
          writeSync(fd, JSON.stringify({ pid: process.pid, started_at: new Date().toISOString(), worker_version: WORKER_VERSION }) + '\n')
          fsyncSync(fd)
        } finally {
          closeSync(fd)
        }
        loopLockHeld = true
        return
      } catch (e) {
        if (e?.code !== 'EEXIST') throw e
        let holder = null
        try { holder = JSON.parse(readFileSync(loopLockFile, 'utf8')) } catch {}
        const pid = Number(holder?.pid)
        let alive = false
        if (Number.isInteger(pid) && pid > 0) {
          try { process.kill(pid, 0); alive = true } catch (err) { alive = err?.code === 'EPERM' }
        }
        if (alive) {
          const err = new Error(`WORKER_LOCKED: 已有常驻实例 pid=${pid} 持有 ${loopLockFile}`)
          err.code = 'WORKER_LOCKED'
          throw err
        }
        try { unlinkSync(loopLockFile) } catch {}
      }
    }
    const err = new Error(`WORKER_LOCKED: 无法取得 ${loopLockFile}`)
    err.code = 'WORKER_LOCKED'
    throw err
  }
  function releaseLoopLock() {
    if (!loopLockHeld) return
    loopLockHeld = false
    try {
      const cur = JSON.parse(readFileSync(loopLockFile, 'utf8'))
      if (Number(cur?.pid) === process.pid) unlinkSync(loopLockFile)
    } catch {}
  }
  acquireLoopLock()
  process.on('exit', releaseLoopLock)
  for (const sig of ['SIGINT', 'SIGTERM']) {
    try { process.on(sig, () => { releaseLoopLock(); process.exit(0) }) } catch {}
  }

  // 常驻轮询
  const POLL_MS = Number(env.TJ_GR_POLL_MS || 5000)
  // 看门狗心跳：每轮 runOnce 后写时间戳，供 watchdog-worker.ps1 监控进程是否假死。
  // 路径固定指向 worker logs 目录（可经 bridge 读白名单 C:\TJ_STAGE29 读取核对）。
  const heartbeatFile = path.join(HERE, '..', '..', '..', 'logs', 'worker.heartbeat.json')
  const writeHeartbeat = () => {
    try { writeFileSync(heartbeatFile, JSON.stringify({ ts: new Date().toISOString(), pid: process.pid }) + '\n') } catch {}
  }
  // IRS 看护：BOTP 时保持全屏、记下 IRS 程序路径；没开时（TJ_IRS_AUTOLOGIN=true 才）自动打开登录 BOTP。
  // 只在两轮 runOnce 之间跑，不与 PAD 录单并发；非 BOTP / 登录框一律不碰。
  // Session-gate phase 1: keeper paused, regardless of legacy keeper/autologin env.
  // No screenshots, maximization or automatic login; PAD is the only desktop writer.
  for (;;) {
    try {
      // 运行窗开场重置/收尾：只在本轮之前做，绝不与 PAD 录单并发。
      try {
        const resetResult = await windowReset.runOnce()
        if (resetResult?.action && resetResult.action !== 'none') console.log('[irs-window-reset] action', JSON.stringify(resetResult))
      } catch (e) { console.error('[irs-window-reset]', e?.message || e) }
      try { await keeper.tick() } catch (e) { console.error('[irs-keeper]', e?.message || e) }
      const summary = await runtime.runOnce()
      writeHeartbeat()
      if (summary.gr?.stopped || summary.po?.stopped) {
        throw new WorkerError('WORKER_HALTED', 'IRS 桌面已持久暂停，停止常驻进程，须先核对真实单据与界面')
      }
    } catch (e) {
      if (['WORKER_HALTED', 'WORKER_LOCKED', 'WORKER_LOCK_REQUIRED'].includes(e?.code)) throw e
      console.error('[worker]', e.message)
    }
    await new Promise((r) => setTimeout(r, POLL_MS))
  }
}

main().catch((e) => {
  console.error(JSON.stringify({ ok: false, error: e?.message || String(e), code: e?.code }))
  process.exit(1)
})
