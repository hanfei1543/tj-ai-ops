// IRS 运行窗「开场重置」与「结束收尾」（worker 常驻循环里，每轮 runOnce 之前调用一次）。
//
// 用户定调的新运行模式：白天店员提交的单子在网站累积，固定夜间跑；晚上没人用 IRS。
// 运行窗 20:00 → 次日 03:00（本地时区），准备窗 19:55 起。看护（irs-keeper）只做「保持全屏」，
// 账号门（irs-session-gate）只做「这一轮能不能录单」；本模块是唯一允许「关 IRS / 重开 / 登录 BOTP」的地方：
//
//   * 准备窗/运行窗内、且现有会话不是「机器人自己登的」→ 直接关掉 IRS（用户已授权丢未保存草稿）
//     → 重开 → 登录 BOTP → 最大化主窗 → 写 source=self-login 的会话证据。
//   * 运行窗结束后（默认 03:00–04:00 收尾窗）且队列里没有在跑的任务 → 关掉 IRS 并作废会话，
//     让第二天店员开机是干净状态（开关 TJ_IRS_CLOSE_AFTER_WINDOW，默认 true）。
//   * 失败一律 fail-closed：不写会话、不掩盖，按 TJ_IRS_RESET_RETRY_MS（默认 120000）退避后重试。
//
// 关进程只走现有通道，不改桥：bridge 白名单里的 agent-desktop `close-app <app> --force` 是首选；
// 若它没把进程干掉，再用本机 taskkill /F（worker 与 IRS 同机，属本机能力，不是新桥能力）。
// 账号密码只从 .env 读（TJ_IRS_BOTP_USER / TJ_IRS_BOTP_PASSWORD），本模块绝不打印其值。
import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import { execFile, spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createBotpLogin, bridgeCall, classifyIrsWindows, isWindowFull } from './irs-keeper.mjs'
import { writeSessionState, invalidateSessionState } from './irs-session-gate.mjs'

const IRS_APP = 'irsPOS.exe'
const HERE = path.dirname(fileURLToPath(import.meta.url))
export const DEFAULT_SESSION_FILE = path.resolve(HERE, '../../../logs/irs-session.json')
export const DEFAULT_EXE_CACHE_FILE = path.resolve(HERE, '../../../logs/irs-exe-path.txt')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function mod(n, m) {
  return ((n % m) + m) % m
}

/** "HH:MM" → 一天中的分钟数；非法返回 NaN。 */
export function parseClock(text) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(text ?? ''))) return NaN
  const [h, m] = String(text).split(':').map(Number)
  return h * 60 + m
}

/** m 是否落在 [from, from+len) 内（自动跨午夜）。 */
function inSpan(m, from, len) {
  if (!Number.isFinite(from) || !Number.isFinite(len) || !(len > 0)) return false
  return mod(m - from, 1440) < len
}

/**
 * 判定当前处于哪一段（全部按 Node 宿主本地时钟，跨午夜用分钟数取模，不做 UTC 偏移换算）：
 *   window：运行窗 [start, end)  —— 与 irs-session-gate 完全一致（含起点、不含终点）
 *   prep：  准备窗 [start-prep, start) —— 可以重置，但录单门仍由 gate 拒绝
 *   close： 收尾窗 [end, end+closeMin) —— 只做关 IRS + 作废会话
 *   idle：  其余时间
 * 配置非法 → phase='invalid'（调用方必须什么都不做）。
 */
export function windowPlan({ env = {}, now = new Date() } = {}) {
  const startText = env.TJ_IRS_WINDOW_START ?? '20:00'
  const endText = env.TJ_IRS_WINDOW_END ?? '03:00'
  const prepMin = Number(env.TJ_IRS_WINDOW_PREP_MIN ?? 5)
  const closeMin = Number(env.TJ_IRS_CLOSE_WINDOW_MIN ?? 60)
  const plan = { startText, endText, prepMin, closeMin, phase: 'invalid', minute: NaN, windowLen: NaN }
  const date = new Date(now)
  if (!Number.isFinite(date.getTime())) return plan
  const startMin = parseClock(startText)
  const endMin = parseClock(endText)
  if (!Number.isFinite(startMin) || !Number.isFinite(endMin) || startMin === endMin) return plan
  if (!Number.isFinite(prepMin) || prepMin < 0 || !Number.isFinite(closeMin) || closeMin < 0) return plan
  const windowLen = mod(endMin - startMin, 1440)
  if (!(windowLen > 0) || windowLen >= 1440) return plan
  const minute = date.getHours() * 60 + date.getMinutes()
  plan.minute = minute
  plan.windowLen = windowLen
  plan.startMin = startMin
  plan.endMin = endMin
  if (inSpan(minute, startMin, windowLen)) plan.phase = 'window'
  else if (inSpan(minute, mod(startMin - prepMin, 1440), prepMin)) plan.phase = 'prep'
  else if (inSpan(minute, endMin, closeMin)) plan.phase = 'close'
  else plan.phase = 'idle'
  return plan
}

function localStamp(ms) {
  const d = new Date(ms)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

/**
 * @param {{
 *   env?: object, bridgeUrl: string, now?: () => number,
 *   gate?: null | (() => Promise<boolean>), keeper?: null | { cachedExe?: () => string|null },
 *   log?: object, fetchImpl?: Function, execImpl?: Function, spawnImpl?: Function, sleepImpl?: Function,
 *   sessionFile?: string, exeCacheFile?: string, login?: null | Function,
 *   isIdle?: () => Promise<boolean>, writeSession?: Function, invalidateSession?: Function,
 *   pollMs?: number, closeWaitMs?: number, launchWaitMs?: number,
 * }} opts
 */
export function createWindowReset({
  env = {},
  bridgeUrl,
  now = () => Date.now(),
  gate = null,
  keeper = null,
  log = console,
  fetchImpl = fetch,
  execImpl = execFile,
  spawnImpl = spawn,
  sleepImpl = sleep,
  sessionFile = DEFAULT_SESSION_FILE,
  exeCacheFile = DEFAULT_EXE_CACHE_FILE,
  login = null,
  isIdle = async () => true,
  writeSession = writeSessionState,
  invalidateSession = invalidateSessionState,
  pollMs = 1000,
  closeWaitMs = 20000,
  launchWaitMs = 60000,
} = {}) {
  const enabled = env.TJ_IRS_WINDOW_RESET !== 'false'
  const closeAfterWindow = env.TJ_IRS_CLOSE_AFTER_WINDOW !== 'false'
  const retryMsRaw = Number(env.TJ_IRS_RESET_RETRY_MS ?? 120000)
  const retryMs = Number.isFinite(retryMsRaw) && retryMsRaw >= 0 ? retryMsRaw : 120000
  const creds = { userId: env.TJ_IRS_BOTP_USER || '', password: env.TJ_IRS_BOTP_PASSWORD || '' }
  const loginFn = login || createBotpLogin({ userId: creds.userId, password: creds.password, sleepImpl })
  const call = (args, timeoutMs) => bridgeCall(bridgeUrl, fetchImpl, args, timeoutMs ?? 20000)
  // 轮询步长必须为正：pollMs=0 会让等待循环变成死循环。
  const stepMs = Number.isFinite(pollMs) && pollMs > 0 ? pollMs : 250

  let lastFailureAt = 0
  let backoffLogged = false
  let closedDayKey = null

  const say = (msg) => { try { log?.log?.(`[irs-window-reset] ${msg}`) } catch {} }

  function readSession() {
    try { return JSON.parse(readFileSync(sessionFile, 'utf8')) } catch { return null }
  }

  function psOut(script) {
    return new Promise((resolve) => {
      try {
        execImpl('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
          { windowsHide: true, timeout: 20000 }, (err, stdout) => resolve(err ? '' : String(stdout || '').trim()))
      } catch { resolve('') }
    })
  }

  async function listIrs() {
    const r = await call(['list-windows', '--app', IRS_APP])
    if (!r.ok) return { ok: false, error: r.error || 'bridge_unavailable' }
    return { ok: true, c: classifyIrsWindows(r.data), wins: Array.isArray(r.data) ? r.data : [] }
  }

  async function irsAppPresent() {
    const r = await call(['list-apps'])
    if (!r.ok) return null
    const apps = Array.isArray(r.data?.apps) ? r.data.apps : (Array.isArray(r.data) ? r.data : [])
    return apps.some((a) => String(a?.name || '').toLowerCase() === IRS_APP.toLowerCase())
  }

  async function waitGone(maxMs) {
    for (let t = 0; t <= maxMs; t += stepMs) {
      const present = await irsAppPresent()
      if (present === false) return true
      if (present === null) return false // 桥不可达：无法证明已关，按失败处理
      if (t < maxMs) await sleepImpl(stepMs)
    }
    return false
  }

  async function localKill() {
    return new Promise((resolve) => {
      try {
        execImpl('taskkill', ['/F', '/IM', IRS_APP, '/T'], { windowsHide: true, timeout: 20000 },
          (err) => resolve(!err))
      } catch { resolve(false) }
    })
  }

  /** 关掉 IRS：先桥 close-app --force（白名单原命令），确认没死再本机 taskkill /F。 */
  async function closeIrs() {
    let present
    try { present = await irsAppPresent() } catch (e) { return { ok: false, method: 'none', reason: `bridge_unavailable:${e?.message || e}` } }
    if (present === false) {
      say('close skipped reason=not_running')
      return { ok: true, closed: false, method: 'none' }
    }
    if (present === null) return { ok: false, method: 'none', reason: 'bridge_unavailable' }
    say(`close begin method=bridge close-app ${IRS_APP} --force`)
    const r = await call(['close-app', IRS_APP, '--force'], 30000)
    say(`close bridge ok=${r.ok} error=${r.error || ''}`)
    if (await waitGone(closeWaitMs)) {
      say('close done method=bridge_close_app_force')
      return { ok: true, closed: true, method: 'bridge_close_app_force' }
    }
    say('close fallback method=local_taskkill')
    const killed = await localKill()
    say(`close fallback ok=${killed}`)
    if (await waitGone(closeWaitMs)) {
      say('close done method=local_taskkill')
      return { ok: true, closed: true, method: 'local_taskkill' }
    }
    return { ok: false, method: 'failed', reason: 'close_failed' }
  }

  async function processExePath() {
    const p = await psOut('(Get-Process irsPOS -ErrorAction SilentlyContinue | Select-Object -First 1).Path')
    return p && /irsPOS\.exe$/i.test(p) ? p : null
  }

  function cachedExe() {
    try {
      if (typeof keeper?.cachedExe === 'function') {
        const p = keeper.cachedExe()
        if (p) return p
      }
      const p = readFileSync(exeCacheFile, 'utf8').trim()
      return p && existsSync(p) ? p : null
    } catch { return null }
  }

  async function launchIrs(exe) {
    say(`launch exe=${exe}`)
    try {
      const child = spawnImpl(exe, [], { detached: true, stdio: 'ignore', cwd: exe.replace(/\\[^\\]+$/, '') })
      child?.unref?.()
    } catch (e) {
      return { ok: false, reason: `spawn_failed:${e?.message || e}` }
    }
    for (let t = 0; t <= launchWaitMs; t += stepMs) {
      const lw = await listIrs()
      if (lw.ok && lw.c.state !== 'none') {
        say(`launch window appeared state=${lw.c.state} after_ms=${t}`)
        return { ok: true }
      }
      if (t < launchWaitMs) await sleepImpl(stepMs)
    }
    return { ok: false, reason: 'launch_window_timeout' }
  }

  async function getDisplay() {
    const r = await call(['list-displays'])
    const d = Array.isArray(r.data) ? (r.data.find((x) => x.is_primary) || r.data[0]) : null
    return d?.bounds || null
  }

  async function maximizeMain() {
    let lw = await listIrs()
    if (!lw.ok) return { ok: false, reason: 'bridge_unavailable' }
    if (lw.c.state !== 'main') return { ok: false, reason: `state_${lw.c.state}` }
    let main = lw.c.main
    if (main.minimized === true) {
      say(`restore window_id=${main.id}`)
      await call(['restore', '--window-id', String(main.id)])
      await sleepImpl(stepMs)
      lw = await listIrs()
      if (!lw.ok || lw.c.state !== 'main') return { ok: false, reason: 'restore_failed' }
      main = lw.c.main
    }
    const disp = await getDisplay()
    if (isWindowFull(main.bounds, disp)) {
      say(`maximize skipped reason=already_full ${main.bounds?.width}x${main.bounds?.height}`)
      return { ok: true, window: main }
    }
    say(`maximize window_id=${main.id} from=${main.bounds?.width}x${main.bounds?.height}`)
    const r = await call(['maximize', '--window-id', String(main.id)])
    say(`maximize ok=${r.ok} error=${r.error || ''}`)
    await sleepImpl(stepMs)
    const after = await listIrs()
    if (!after.ok || after.c.state !== 'main') return { ok: false, reason: 'maximize_unverified' }
    return { ok: true, window: after.c.main, maximized: true }
  }

  /** 会话是否已是「机器人自己登陆的那一次」——不看 gate 的窗口判定，只看证据与现场是否对得上。 */
  async function selfLoginEvidence() {
    const s = readSession()
    if (!s || s.user !== 'BOTP' || s.source !== 'self-login' || !Number.isInteger(s.pid)) {
      return { fresh: false, reason: 'no_self_login' }
    }
    const lw = await listIrs()
    if (!lw.ok) return { fresh: false, reason: 'bridge_unavailable' }
    if (lw.c.state === 'login') return { fresh: false, reason: 'login_window' }
    if (lw.c.state !== 'main') return { fresh: false, reason: `state_${lw.c.state}` }
    const w = lw.c.main
    if (w.pid !== s.pid || w.process_instance !== s.process_instance) return { fresh: false, reason: 'process_mismatch' }
    if (w.minimized !== false || w.visible === false) return { fresh: false, reason: 'main_not_visible' }
    return { fresh: true, window: w }
  }

  function fail(step, reason) {
    lastFailureAt = now()
    backoffLogged = false
    say(`reset failed step=${step} reason=${reason} retry_in_ms=${retryMs}`)
    return { action: 'reset_failed', step, reason }
  }

  async function reset(plan) {
    say(`reset begin phase=${plan.phase} local=${localStamp(now())} window=${plan.startText}->${plan.endText} prep_min=${plan.prepMin}`)
    let before
    try { before = await listIrs() } catch (e) { return fail('observe', `bridge_unavailable:${e?.message || e}`) }
    const beforeMain = before.ok && before.c.state === 'main' ? before.c.main : null
    say(`reset observe irs_state=${before.ok ? before.c.state : 'bridge_unavailable'} pid=${beforeMain?.pid ?? '-'} instance=${beforeMain?.process_instance ?? '-'}`)
    invalidateSession('window-reset-begin', { sessionFile })

    // 程序路径要在关进程之前拿到（缓存缺失时只能从活进程读）。
    let exe = cachedExe()
    if (!exe && beforeMain) {
      exe = await processExePath()
      if (exe) { try { writeFileSync(exeCacheFile, exe + '\n'); say(`exe cached ${exe}`) } catch {} }
    }
    if (!exe) return fail('exe_path', 'exe_unknown')

    const closed = await closeIrs()
    if (!closed.ok) return fail('close', closed.reason || 'close_failed')

    const launched = await launchIrs(exe)
    if (!launched.ok) return fail('launch', launched.reason || 'launch_failed')

    if (!login && (!creds.userId || !creds.password)) return fail('login', 'credentials_missing')
    let loginOk = false
    try {
      say('login begin (BOTP, physical click + per-key typing; credentials never logged)')
      loginOk = (await loginFn({ call })) === true
    } catch (e) {
      return fail('login', `login_exception:${e?.message || e}`)
    }
    say(`login result ok=${loginOk}`)
    if (!loginOk) return fail('login', 'login_failed')

    const max = await maximizeMain()
    if (!max.ok) return fail('maximize', max.reason || 'maximize_failed')

    const final = await listIrs()
    if (!final.ok) return fail('verify', 'bridge_unavailable')
    if (final.c.state === 'login') return fail('verify', 'login_window_still_present')
    if (final.c.state !== 'main') return fail('verify', `state_${final.c.state}`)
    const w = final.c.main
    if (w.minimized !== false || w.visible === false) return fail('verify', 'main_not_visible')
    if (!Number.isInteger(w.pid) || typeof w.process_instance !== 'string' || !w.process_instance) {
      return fail('verify', 'window_identity_missing')
    }
    const disp = await getDisplay()
    const full = isWindowFull(w.bounds, disp)
    if (!full) say(`warn main window not full ${w.bounds?.width}x${w.bounds?.height}（PAD 可能找不到按钮）`)

    const state = writeSession({
      user: 'BOTP',
      at: new Date(now()).toISOString(),
      pid: w.pid,
      process_instance: w.process_instance,
      source: 'self-login',
      sessionFile,
    })
    say(`session written source=${state?.source} user=${state?.user} pid=${state.pid} instance=${state.process_instance} full=${full} pid_changed=${beforeMain ? String(beforeMain.pid !== w.pid) : 'unknown'}`)
    lastFailureAt = 0
    backoffLogged = false
    return { action: 'reset_done', pid: state.pid, process_instance: state.process_instance, full, method: closed.method }
  }

  function dayKey(ms) {
    const d = new Date(ms)
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
  }

  async function closeAtWindowEnd() {
    const key = dayKey(now())
    if (closedDayKey === key) return { action: 'none', reason: 'already_closed_today' }
    // 「没有在跑的任务」是关 IRS 的前提；判据由装配层注入（队列 Processing 为空）。
    // 判不出来 / 判为忙 → 宁可不关（fail-closed）。
    let idle = false
    try { idle = (await isIdle()) === true } catch { idle = false }
    if (!idle) {
      say('close-after-window skipped reason=task_running_or_unknown')
      return { action: 'none', reason: 'task_running'
      }
    }
    say(`close-after-window begin local=${localStamp(now())} window_end=${env.TJ_IRS_WINDOW_END ?? '03:00'}`)
    invalidateSession('window-ended', { sessionFile })
    say('session invalidated reason=window-ended')
    const closed = await closeIrs()
    if (!closed.ok) {
      lastFailureAt = now()
      say(`close-after-window failed retry_in_ms=${retryMs}`)
      return { action: 'close_failed', reason: closed.reason || 'close_failed' }
    }
    closedDayKey = key
    lastFailureAt = 0
    say(`close-after-window done method=${closed.method}`)
    return { action: 'closed_after_window', method: closed.method }
  }

  /** 一轮检查：idle 时零桥调用；窗口内只在「没有有效 self-login」时动手。 */
  async function runOnce() {
    if (!enabled) return { action: 'disabled', phase: 'idle' }
    try {
      return await runOnceUnsafe()
    } catch (e) {
      // 桥异常/代码异常一律 fail-closed：不动会话、不吞掉日志，下一轮按退避再来。
      say(`error ${e?.message || e}`)
      return { action: 'error', reason: String(e?.message || e) }
    }
  }

  async function runOnceUnsafe() {
    const plan = windowPlan({ env, now: new Date(now()) })
    if (plan.phase === 'invalid') {
      say(`invalid window config start=${plan.startText} end=${plan.endText} prep_min=${plan.prepMin} — 不做任何动作`)
      return { action: 'none', phase: 'invalid' }
    }
    if (plan.phase === 'idle') return { action: 'none', phase: 'idle' }
    if (plan.phase === 'close') {
      if (!closeAfterWindow) return { action: 'none', phase: 'close', reason: 'close_disabled' }
      return { phase: 'close', ...(await closeAtWindowEnd()) }
    }
    // prep / window
    const ev = await selfLoginEvidence()
    if (ev.fresh) {
      const gateOk = plan.phase === 'window' && typeof gate === 'function' ? (await gate()) === true : true
      if (gateOk) {
        say('skip reason=self_login_fresh')
        return { action: 'none', phase: plan.phase, reason: 'self_login_fresh' }
      }
    }
    if (lastFailureAt && now() - lastFailureAt < retryMs) {
      const remaining = retryMs - (now() - lastFailureAt)
      if (!backoffLogged) {
        say(`backoff remaining_ms=${remaining}`)
        backoffLogged = true
      }
      return { action: 'none', phase: plan.phase, reason: 'backoff', remaining_ms: remaining }
    }
    return { phase: plan.phase, ...(await reset(plan)) }
  }

  function summary() {
    return [
      `window=${env.TJ_IRS_WINDOW_START ?? '20:00'}->${env.TJ_IRS_WINDOW_END ?? '03:00'}`,
      `prep_min=${env.TJ_IRS_WINDOW_PREP_MIN ?? 5}`,
      `close_after_window=${closeAfterWindow}`,
      `retry_ms=${retryMs}`,
      `creds=${creds.userId && creds.password ? 'present' : 'missing'}`,
      `enabled=${enabled}`,
    ].join(' ')
  }

  return { runOnce, summary, windowPlan: (at) => windowPlan({ env, now: at ?? new Date(now()) }) }
}