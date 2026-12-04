// IRS 看护（worker 常驻循环里每分钟一次，只在两轮任务之间运行，不与 PAD 录单并发）：
//   * IRS 开着且账号门判定当前会话可用、窗口没全屏 → 最大化（窗口缩小会让 PAD 找不到 Vendor→Purchase Order 按钮）。
//   * 账号判定一律由装配层注入（ir-session-gate）；本模块不再截图识字、不再自行登录。
//   * 是登录框 / 其他窗口 / 非运行窗 → 什么都不做。
//   * 关 IRS / 重开 / 登录 BOTP 已移交 irs-window-reset（运行窗开场重置），本模块的启动/登录分支仅为历史兼容保留。
//   * IRS 开着时顺便记下 irsPOS.exe 路径（写缓存文件），供 irs-window-reset 重新打开时使用。
// UI 读写全部经桥（agent-desktop）；读进程路径/启动程序用本机 PowerShell/spawn（worker 本就跑在 IRS 机）。
import { execFile, spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const MAIN_TITLE = /THIONG JOO/i
const LOGIN_TITLE = /-\s*Login\s*$/i

export async function bridgeCall(bridgeUrl, fetchImpl, args, timeoutMs = 20000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const r = await fetchImpl(bridgeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ args }),
      signal: controller.signal,
    })
    const env = await r.json()
    const inner = typeof env?.out === 'string' ? JSON.parse(env.out) : env?.out
    return { ok: env?.ok === true && inner?.ok === true, data: inner?.data, error: inner?.error ?? env?.error }
  } finally {
    clearTimeout(timer)
  }
}

/** 判定 IRS 窗口状态：none（没开）/ login（有登录框）/ main（已登录主窗）/ other（其他非主窗）。 */
export function classifyIrsWindows(wins) {
  const list = Array.isArray(wins) ? wins.filter((w) => w && String(w.app_name || '').toLowerCase() === 'irspos.exe') : []
  if (list.length === 0) return { state: 'none' }
  // Log Off 后主窗口仍在、上面盖一个「… - Login」登录框：视为有人可能正要登录，不碰。
  const loginWin = list.find((w) => LOGIN_TITLE.test(String(w.title || '')))
  if (loginWin) return { state: 'login', login: loginWin, windows: list }
  const main = list.find((w) => MAIN_TITLE.test(String(w.title || '')))
  if (main) return { state: 'main', main, others: list.filter((w) => w !== main) }
  return { state: 'other', windows: list }
}

/** 窗口是否已基本铺满屏幕（最大化时 bounds 会略大于屏幕，如 -8,-8,1936x1056）。 */
export function isWindowFull(bounds, display) {
  if (!bounds || !display) return false
  return bounds.width >= display.width - 4 && bounds.height >= display.height - 80
}

function psOut(script, execImpl = execFile) {
  return new Promise((resolve) => {
    execImpl('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 20000 }, (err, stdout) => {
      resolve(err ? '' : String(stdout || '').trim())
    })
  })
}

export function createIrsKeeper({
  bridgeUrl,
  fetchImpl = fetch,
  exeCacheFile,
  autologin = false,
  intervalMs = 60000,
  execImpl = execFile,
  spawnImpl = spawn,
  isBotp = null, // 账号判定由装配层注入（irs-session-gate）；不再默认截图识字
  login = null, // async ({ call }) => boolean：打开 IRS 后的登录动作（填 BOTP 账号密码），实测登录框结构后提供
  log = console,
  now = () => Date.now(),
} = {}) {
  let lastRun = 0
  let display = null
  const call = (args, t) => bridgeCall(bridgeUrl, fetchImpl, args, t)

  function cachedExe() {
    try {
      const p = readFileSync(exeCacheFile, 'utf8').trim()
      return p && existsSync(p) ? p : null
    } catch { return null }
  }

  async function learnExePath() {
    if (!exeCacheFile || cachedExe()) return
    const p = await psOut('(Get-Process irsPOS -ErrorAction SilentlyContinue | Select-Object -First 1).Path', execImpl)
    if (p && /irsPOS\.exe$/i.test(p)) {
      try { writeFileSync(exeCacheFile, p + '\n'); log?.log?.(`[irs-keeper] 记下 IRS 路径 ${p}`) } catch {}
    }
  }

  async function getDisplay() {
    if (display) return display
    const r = await call(['list-displays'])
    const d = Array.isArray(r.data) ? (r.data.find((x) => x.is_primary) || r.data[0]) : null
    if (d?.bounds) display = d.bounds
    return display
  }

  async function ensureMaximized(main) {
    const disp = await getDisplay()
    if (isWindowFull(main.bounds, disp)) return 'already_full'
    const r = await call(['maximize', '--window-id', String(main.id)])
    log?.log?.(`[irs-keeper] IRS 窗口未全屏（${main.bounds?.width}x${main.bounds?.height}）→ 最大化 ${r.ok ? '成功' : '失败'}`)
    return r.ok ? 'maximized' : 'maximize_failed'
  }

  async function tick({ force = false } = {}) {
    if (!force && now() - lastRun < intervalMs) return { skipped: true }
    lastRun = now()
    const lw = await call(['list-windows', '--app', 'irsPOS.exe'])
    if (!lw.ok) return { state: 'bridge_unavailable' }
    const c = classifyIrsWindows(lw.data)
    if (c.state === 'main') {
      await learnExePath()
      if (c.main.minimized === true) return { state: 'main', action: 'none', reason: 'minimized' }
      // 账号判定必须由装配层注入（session gate）。没配就什么都不做——fail-closed，绝不猜。
      if (typeof isBotp !== 'function') return { state: 'main', action: 'none', reason: 'account_check_not_configured' }
      const botp = await isBotp({ bridgeUrl, fetchImpl })
      if (!botp) return { state: 'main', botp: false, action: 'none' } // 账号门不放行（如非运行窗/会话无证据）：不碰
      return { state: 'main', botp: true, action: await ensureMaximized(c.main) }
    }
    if (c.state === 'login' || c.state === 'other') return { state: c.state, action: 'none' } // 登录框/其他窗口：可能有人正要登录，不碰
    // 没开
    if (!autologin) return { state: 'none', action: 'none', reason: 'autologin_disabled' }
    const exe = cachedExe()
    if (!exe) return { state: 'none', action: 'none', reason: 'exe_unknown' }
    if (typeof login !== 'function') return { state: 'none', action: 'none', reason: 'login_not_configured' }
    log?.log?.(`[irs-keeper] IRS 未打开 → 启动 ${exe}`)
    try {
      const child = spawnImpl(exe, [], { detached: true, stdio: 'ignore', cwd: exe.replace(/\\[^\\]+$/, '') })
      child?.unref?.()
    } catch (e) {
      return { state: 'none', action: 'launch_failed', error: e?.message }
    }
    let ok = false
    try { ok = (await login({ call })) === true } catch (e) { log?.error?.(`[irs-keeper] 登录失败 ${e?.message}`) }
    if (!ok) return { state: 'none', action: 'login_failed' }
    const lw2 = await call(['list-windows', '--app', 'irsPOS.exe'])
    const c2 = classifyIrsWindows(lw2.data)
    if (c2.state !== 'main') return { state: 'none', action: 'login_unverified' }
    const botp = await isBotp({ bridgeUrl, fetchImpl })
    if (!botp) return { state: 'main', action: 'login_not_botp' }
    return { state: 'main', botp: true, action: 'launched_' + (await ensureMaximized(c2.main)) }
  }

  return { tick, cachedExe }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function findByNative(node, value) {
  if (!node || typeof node !== 'object') return null
  if (node.native_id && node.native_id.value === value) return node
  for (const c of node.children || []) {
    const r = findByNative(c, value)
    if (r) return r
  }
  return null
}

/**
 * IRS 登录框自动填 BOTP（2026-12-03 实测可行的做法）：
 * 账号框（beUserID 第一个子 edit）与密码框（txtPassword）都不接受 set-value/type，
 * 只能 物理点击框中心 → ctrl+a → 逐字 press；最后语义点击 btnOK，等登录框消失。
 * 只在 IRS 刚由 worker 启动、无人使用时调用（--headed 会移动鼠标、抢焦点）。
 */
export function createBotpLogin({ userId, password, waitMs = 90000, pollMs = 2000, sleepImpl = sleep } = {}) {
  return async function login({ call }) {
    if (!userId || !password) return false
    let loginWin = null
    for (let t = 0; t < waitMs; t += pollMs) {
      const lw = await call(['list-windows', '--app', 'irsPOS.exe'])
      loginWin = (Array.isArray(lw.data) ? lw.data : []).find((w) => LOGIN_TITLE.test(String(w.title || '')))
      if (loginWin) break
      await sleepImpl(pollMs)
    }
    if (!loginWin) return false
    await sleepImpl(1500)
    const snap = await call(['snapshot', '--window-id', String(loginWin.id)])
    const tree = snap.data?.tree
    const userField = findByNative(tree, 'beUserID')?.children?.[0]
    const pwNode = findByNative(tree, 'txtPassword')
    const pwField = pwNode?.children?.[0] || pwNode
    const okBtn = findByNative(tree, 'btnOK')
    if (!userField?.ref_id || !pwField?.ref_id || !okBtn?.ref_id) return false
    async function fill(ref, text) {
      const b = await call(['get', ref, '--property', 'bounds'])
      const v = b.data?.value
      if (!v) return false
      const xy = `${Math.round(v.x + v.width / 2)},${Math.round(v.y + v.height / 2)}`
      if (!(await call(['mouse-click', '--xy', xy, '--headed'])).ok) return false
      await sleepImpl(300)
      await call(['press', 'ctrl+a', '--headed'])
      await call(['press', 'backspace', '--headed'])
      for (const ch of String(text).toLowerCase()) {
        if (!(await call(['press', ch, '--headed'])).ok) return false
      }
      return true
    }
    if (!(await fill(userField.ref_id, userId))) return false
    if (!(await fill(pwField.ref_id, password))) return false
    await call(['click', okBtn.ref_id])
    for (let t = 0; t < 30000; t += pollMs) {
      await sleepImpl(pollMs)
      const lw = await call(['list-windows', '--app', 'irsPOS.exe'])
      const wins = Array.isArray(lw.data) ? lw.data : []
      if (!wins.some((w) => LOGIN_TITLE.test(String(w.title || ''))) && wins.some((w) => MAIN_TITLE.test(String(w.title || '')))) return true
    }
    return false
  }
}

