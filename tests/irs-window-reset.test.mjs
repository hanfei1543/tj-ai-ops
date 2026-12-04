import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createWindowReset, windowPlan, parseClock } from '../scripts/windows/gr-worker/irs-window-reset.mjs'

const MAIN_TITLE = 'THIONG JOO HARDWARE & MACHINERY S/B'
const DISPLAY = { x: 0, y: 0, width: 1920, height: 1080 }
const SMALL = { x: 134, y: 116, width: 1036, height: 524 }
const FULL = { x: -8, y: -8, width: 1936, height: 1056 }

function at(hour, minute, day = 3) {
  return new Date(2026, 11, day, hour, minute, 0).getTime()
}

// —— 运行的假机器：进程、窗口、会话文件都按真实桥的返回形状模拟 ——
function machine(t, {
  running = true, loggedIn = true, pid = 100, bounds = SMALL, minimized = false,
  session = null, clock = at(20, 5), idle = true, gateOk = true, closeAppWorks = true,
} = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tj-reset-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sessionFile = path.join(dir, 'irs-session.json')
  const exeCacheFile = path.join(dir, 'irs-exe-path.txt')
  writeFileSync(exeCacheFile, 'C:\\Program Files (x86)\\IRS\\irsPos\\irsPOS.exe\n')
  if (session) writeFileSync(sessionFile, JSON.stringify(session))

  const state = { running, loggedIn, pid, bounds, minimized, clock, closeAppWorks }
  state.instance = `windows-proc-v1:${state.pid}:1`
  const calls = []
  const logs = []

  const wins = () => {
    if (!state.running) return []
    const main = { app_name: 'irsPOS.exe', id: 'w-main', title: MAIN_TITLE, pid: state.pid,
      process_instance: state.instance, minimized: state.minimized, visible: true, bounds: state.bounds }
    if (state.loggedIn) return [main]
    return [{ ...main, id: 'w-login', title: `THIONG JOO - Login`, minimized: false }, main]
  }

  const fetchImpl = async (_url, opts) => {
    const { args } = JSON.parse(opts.body)
    calls.push(args)
    const reply = (data) => ({ ok: true, json: async () => ({ ok: true, out: JSON.stringify({ ok: true, data }) }) })
    switch (args[0]) {
      case 'list-windows': return reply(wins())
      case 'list-apps': return reply({ apps: state.running ? [{ name: 'irsPOS.exe', pid: state.pid }] : [] })
      case 'list-displays': return reply([{ is_primary: true, bounds: DISPLAY }])
      case 'close-app':
        if (args[1] !== 'irsPOS.exe') return reply(null)
        if (state.closeAppWorks) state.running = false
        return reply(null)
      case 'maximize':
        state.bounds = FULL
        state.minimized = false
        return reply(null)
      case 'restore':
        state.minimized = false
        return reply(null)
      default: return reply(null)
    }
  }
  const execImpl = (cmd, args, _o, cb) => {
    calls.push([cmd, ...args])
    if (cmd === 'taskkill') state.running = false
    if (typeof cb === 'function') cb(null, '')
    return { on() {} }
  }
  const spawnImpl = (exe) => { calls.push(['spawn', exe]); state.running = true; state.loggedIn = false; return { unref() {} } }
  const sleepImpl = async () => {}

  const windowReset = createWindowReset({
    env: { TJ_IRS_WINDOW_START: '20:00', TJ_IRS_WINDOW_END: '03:00', ...(machine.env || {}) },
    bridgeUrl: 'http://bridge',
    now: () => state.clock,
    fetchImpl, execImpl, spawnImpl, sleepImpl,
    sessionFile, exeCacheFile,
    keeper: { cachedExe: () => 'C:\\Program Files (x86)\\IRS\\irsPos\\irsPOS.exe' },
    gate: async () => gateOk,
    isIdle: async () => idle,
    log: { log: (m) => logs.push(m), error: (m) => logs.push(m) },
    login: async () => {
      if (machine.loginOk === false) return false
      state.loggedIn = true
      state.pid = 4242
      state.instance = `windows-proc-v1:${state.pid}:9`
      return true
    },
    closeWaitMs: 0,
    launchWaitMs: 0,
  })
  const helpers = {
    state, calls, logs, sessionFile, windowReset,
    session: () => { try { return JSON.parse(readFileSync(sessionFile, 'utf8')) } catch { return null } },
    advance: (ms) => { state.clock += ms },
  }
  return helpers
}

for (const [hour, minute, expected] of [
  [19, 54, 'idle'], [19, 55, 'prep'], [19, 59, 'prep'], [20, 0, 'window'],
  [23, 30, 'window'], [0, 0, 'window'], [2, 59, 'window'], [3, 0, 'close'],
  [3, 59, 'close'], [4, 0, 'idle'], [12, 0, 'idle'],
]) {
  test(`窗口相位 ${hour}:${minute} => ${expected}`, () => {
    assert.equal(windowPlan({ now: new Date(at(hour, minute)) }).phase, expected)
  })
}

test('自定义白天窗口的准备窗/收尾窗同样按起点含、终点不含', () => {
  const env = { TJ_IRS_WINDOW_START: '09:00', TJ_IRS_WINDOW_END: '17:00', TJ_IRS_WINDOW_PREP_MIN: '5', TJ_IRS_CLOSE_WINDOW_MIN: '30' }
  const p = (h, m) => windowPlan({ env, now: new Date(at(h, m)) }).phase
  assert.equal(p(8, 54), 'idle')
  assert.equal(p(8, 55), 'prep')
  assert.equal(p(9, 0), 'window')
  assert.equal(p(16, 59), 'window')
  assert.equal(p(17, 0), 'close')
  assert.equal(p(17, 29), 'close')
  assert.equal(p(17, 30), 'idle')
})

test('非法窗口配置 → invalid，且 runOnce 不做任何动作', async (t) => {
  for (const env of [{ TJ_IRS_WINDOW_START: '25:00' }, { TJ_IRS_WINDOW_END: '3:00' }, { TJ_IRS_WINDOW_START: '20:00', TJ_IRS_WINDOW_END: '20:00' }]) {
    assert.equal(windowPlan({ env, now: new Date(at(20, 30)) }).phase, 'invalid')
    const m = machine(t, { clock: at(20, 30) })
    const wr = createWindowReset({ env, bridgeUrl: 'x', now: () => m.state.clock, fetchImpl: async () => { throw new Error('no calls allowed') } })
    assert.equal((await wr.runOnce()).phase, 'invalid')
  }
  assert.ok(Number.isNaN(parseClock('7:00')))
  assert.equal(parseClock('03:00'), 180)
})

test('运行窗外（非准备/收尾）零桥调用', async (t) => {
  const m = machine(t, { clock: at(12, 0) })
  const r = await m.windowReset.runOnce()
  assert.equal(r.action, 'none')
  assert.equal(r.phase, 'idle')
  assert.deepEqual(m.calls, [])
})

test('operator-verified 会话 → 完整重置：关、开、登录、最大化、写 self-login', async (t) => {
  const m = machine(t, {
    clock: at(20, 5),
    session: { schema: 'tj.irs.session.v1', user: 'BOTP', at: new Date(at(12, 0)).toISOString(),
      pid: 100, process_instance: 'windows-proc-v1:100:1', source: 'operator-verified' },
  })
  const r = await m.windowReset.runOnce()
  assert.equal(r.action, 'reset_done')
  assert.equal(r.full, true)
  assert.ok(m.calls.some((a) => a[0] === 'close-app' && a[1] === 'irsPOS.exe' && a[2] === '--force'))
  assert.ok(m.calls.some((a) => a[0] === 'spawn'))
  assert.ok(m.calls.some((a) => a[0] === 'maximize'))
  const s = m.session()
  assert.equal(s.source, 'self-login')
  assert.equal(s.pid, 4242)
  assert.equal(s.process_instance, 'windows-proc-v1:4242:9')
  assert.ok(m.logs.some((l) => l.startsWith('[irs-window-reset] session written')))
})

test('准备窗（19:55）就会重置，但会话不算进运行窗（gate 仍按时间拒）', async (t) => {
  const m = machine(t, { clock: at(19, 55) })
  const r = await m.windowReset.runOnce()
  assert.equal(r.action, 'reset_done')
  assert.equal(r.phase, 'prep')
  assert.equal(m.session().source, 'self-login')
})

test('已是有效 self-login → 什么都不做', async (t) => {
  const m = machine(t, { clock: at(21, 0) })
  writeFileSync(m.sessionFile, JSON.stringify({ schema: 'tj.irs.session.v1', user: 'BOTP',
    at: new Date(at(20, 30)).toISOString(), pid: 100, process_instance: 'windows-proc-v1:100:1', source: 'self-login' }))
  m.calls.length = 0
  const r = await m.windowReset.runOnce()
  assert.equal(r.action, 'none')
  assert.equal(r.reason, 'self_login_fresh')
  assert.equal(m.calls.some((a) => a[0] === 'close-app' || a[0] === 'spawn' || a[0] === 'maximize'), false)
})

test('self-login 证据与现场不符（pid 变了）→ 仍要重置', async (t) => {
  const m = machine(t, { clock: at(21, 0), pid: 777 })
  writeFileSync(m.sessionFile, JSON.stringify({ schema: 'tj.irs.session.v1', user: 'BOTP',
    at: new Date(at(20, 30)).toISOString(), pid: 100, process_instance: 'windows-proc-v1:100:1', source: 'self-login' }))
  const r = await m.windowReset.runOnce()
  assert.equal(r.action, 'reset_done')
})

test('登录框在场（self-login 会话）→ 重置', async (t) => {
  const m = machine(t, { clock: at(21, 0), loggedIn: false })
  writeFileSync(m.sessionFile, JSON.stringify({ schema: 'tj.irs.session.v1', user: 'BOTP',
    at: new Date(at(20, 30)).toISOString(), pid: 100, process_instance: 'windows-proc-v1:100:1', source: 'self-login' }))
  const r = await m.windowReset.runOnce()
  assert.equal(r.action, 'reset_done')
})

test('重置失败 → 不写会话；退避窗口内不重试，过后再试', async (t) => {
  const m = machine(t, { clock: at(20, 5) })
  // 让登录失败
  const wr = createWindowReset({
    env: { TJ_IRS_RESET_RETRY_MS: '120000' },
    bridgeUrl: 'http://bridge',
    now: () => m.state.clock,
    fetchImpl: async (_u, opts) => {
      const { args } = JSON.parse(opts.body)
      m.calls.push(args)
      const reply = (data) => ({ ok: true, json: async () => ({ ok: true, out: JSON.stringify({ ok: true, data }) }) })
      if (args[0] === 'list-windows') return reply([{ app_name: 'irsPOS.exe', id: 'w-main', title: MAIN_TITLE, pid: 100,
        process_instance: 'windows-proc-v1:100:1', minimized: false, visible: true, bounds: SMALL }])
      if (args[0] === 'list-apps') return reply({ apps: m.state.running ? [{ name: 'irsPOS.exe', pid: 100 }] : [] })
      if (args[0] === 'list-displays') return reply([{ is_primary: true, bounds: DISPLAY }])
      if (args[0] === 'close-app') { m.state.running = false; return reply(null) }
      return reply(null)
    },
    execImpl: (cmd, a, o, cb) => { if (typeof cb === 'function') cb(null, '') },
    spawnImpl: () => { m.state.running = true; return { unref() {} } }, sleepImpl: async () => {},
    sessionFile: m.sessionFile, exeCacheFile: path.join(path.dirname(m.sessionFile), 'irs-exe-path.txt'),
    keeper: { cachedExe: () => 'C:\\irs\\irsPOS.exe' }, gate: async () => true, isIdle: async () => true,
    log: { log: (x) => m.logs.push(x) }, login: async () => false,
    closeWaitMs: 0, launchWaitMs: 0,
  })
  const first = await wr.runOnce()
  assert.equal(first.action, 'reset_failed')
  assert.equal(first.step, 'login')
  assert.equal(m.session(), null)
  assert.ok(m.logs.some((l) => l.includes('reset failed step=login')))

  const closeCalls = () => m.calls.filter((a) => a[0] === 'close-app').length
  const n1 = closeCalls()
  m.state.clock += 60000
  const second = await wr.runOnce()
  assert.equal(second.action, 'none')
  assert.equal(second.reason, 'backoff')
  assert.equal(closeCalls(), n1, '退避窗口内不得再次关 IRS')

  m.state.clock += 61000
  const third = await wr.runOnce()
  assert.equal(third.action, 'reset_failed')
  assert.ok(closeCalls() > n1, '退避过后应重试')
})

test('02:59 仍在运行窗 → 会重置；03:00 进入收尾窗', async (t) => {
  const a = machine(t, { clock: at(2, 59) })
  assert.equal((await a.windowReset.runOnce()).phase, 'window')
  const b = machine(t, { clock: at(3, 0), idle: true })
  assert.equal((await b.windowReset.runOnce()).action, 'closed_after_window')
})

test('收尾窗：作废会话 + 关 IRS，且同一天只做一次', async (t) => {
  const m = machine(t, { clock: at(3, 10), idle: true })
  writeFileSync(m.sessionFile, JSON.stringify({ schema: 'tj.irs.session.v1', user: 'BOTP',
    at: new Date(at(2, 0)).toISOString(), pid: 100, process_instance: 'windows-proc-v1:100:1', source: 'self-login' }))
  const r = await m.windowReset.runOnce()
  assert.equal(r.action, 'closed_after_window')
  assert.equal(m.session(), null)
  assert.equal(m.state.running, false)
  const n = m.calls.filter((a) => a[0] === 'close-app').length
  const r2 = await m.windowReset.runOnce()
  assert.equal(r2.reason, 'already_closed_today')
  assert.equal(m.calls.filter((a) => a[0] === 'close-app').length, n)
})

test('收尾窗：TJ_IRS_CLOSE_AFTER_WINDOW=false → 不关', async (t) => {
  const m = machine(t, { clock: at(3, 10) })
  const wr = createWindowReset({ env: { TJ_IRS_CLOSE_AFTER_WINDOW: 'false' }, bridgeUrl: 'http://bridge',
    now: () => m.state.clock, fetchImpl: async () => { throw new Error('no calls expected') } })
  const r = await wr.runOnce()
  assert.equal(r.action, 'none')
  assert.equal(r.reason, 'close_disabled')
})

test('收尾窗：队列里有在跑的任务（isIdle=false）→ 宁可不关、会话保留', async (t) => {
  const m = machine(t, { clock: at(3, 10), idle: false })
  writeFileSync(m.sessionFile, JSON.stringify({ schema: 'tj.irs.session.v1', user: 'BOTP',
    at: new Date(at(2, 0)).toISOString(), pid: 100, process_instance: 'windows-proc-v1:100:1', source: 'self-login' }))
  const r = await m.windowReset.runOnce()
  assert.equal(r.action, 'none')
  assert.equal(r.reason, 'task_running')
  assert.equal(m.state.running, true)
  assert.ok(m.session(), '会话不能被作废')
})

test('桥不可达 → fail-closed，不写会话、不抛异常', async (t) => {
  const m = machine(t, { clock: at(20, 5) })
  const wr = createWindowReset({ bridgeUrl: 'http://bridge', now: () => m.state.clock,
    fetchImpl: async () => { throw new Error('offline') }, sessionFile: m.sessionFile,
    keeper: { cachedExe: () => 'C:\\irs\\irsPOS.exe' }, gate: async () => true })
  const r = await wr.runOnce()
  assert.equal(r.action, 'reset_failed')
  assert.equal(m.session(), null)
})

test('关进程：桥 close-app 没生效时用本机 taskkill 兜底', async (t) => {
  const m = machine(t, { clock: at(20, 5), closeAppWorks: false })
  const r = await m.windowReset.runOnce()
  assert.equal(r.action, 'reset_done')
  assert.ok(m.calls.some((a) => a[0] === 'taskkill'), '应调用本机 taskkill')
})

test('TJ_IRS_WINDOW_RESET=false → 完全停用', async (t) => {
  const m = machine(t, { clock: at(20, 5) })
  const wr = createWindowReset({ env: { TJ_IRS_WINDOW_RESET: 'false' }, bridgeUrl: 'http://bridge', now: () => m.state.clock,
    fetchImpl: async () => { throw new Error('no calls expected') } })
  assert.equal((await wr.runOnce()).action, 'disabled')
})

test('summary 只报凭据存在与否，不泄露值', () => {
  const wr = createWindowReset({ env: { TJ_IRS_BOTP_USER: 'BOTP', TJ_IRS_BOTP_PASSWORD: 'p@ss-value' }, bridgeUrl: 'x' })
  const s = wr.summary()
  assert.ok(s.includes('creds=present'))
  assert.equal(s.includes('p@ss-value'), false)
})