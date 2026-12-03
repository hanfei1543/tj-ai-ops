// IRS 看护单测：不碰真实桥/进程，全部注入。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createIrsKeeper, classifyIrsWindows, isWindowFull, createBotpLogin } from '../scripts/windows/gr-worker/irs-keeper.mjs'

const DISPLAY = { x: 0, y: 0, width: 1920, height: 1080 }
const MAIN_SMALL = { app_name: 'irsPOS.exe', id: 'w-1', title: 'THIONG JOO HARDWARE & MACHINERY S/B', minimized: false, bounds: { x: 134, y: 116, width: 1036, height: 524 } }
const MAIN_FULL = { ...MAIN_SMALL, bounds: { x: -8, y: -8, width: 1936, height: 1056 } }

function fakeBridge(windowsSeq) {
  const calls = []
  let i = 0
  const fetchImpl = async (_u, opts) => {
    const args = JSON.parse(opts.body).args
    calls.push(args)
    let data = null
    if (args[0] === 'list-windows') data = windowsSeq[Math.min(i++, windowsSeq.length - 1)]
    else if (args[0] === 'list-displays') data = [{ is_primary: true, bounds: DISPLAY }]
    else if (args[0] === 'maximize') data = { action: 'maximize' }
    return { json: async () => ({ ok: true, out: JSON.stringify({ ok: true, data }) }) }
  }
  return { fetchImpl, calls }
}
const noExec = (_c, _a, _o, cb) => cb(null, '')

test('classify / isWindowFull', () => {
  assert.equal(classifyIrsWindows([]).state, 'none')
  assert.equal(classifyIrsWindows([MAIN_SMALL]).state, 'main')
  assert.equal(classifyIrsWindows([{ app_name: 'irsPOS.exe', title: 'Login' }]).state, 'other')
  // Log Off 后：主窗口还在 + 登录框 → login（不能当成已登录）
  assert.equal(classifyIrsWindows([MAIN_FULL, { app_name: 'irsPOS.exe', title: 'THIONG JOO HARDWARE & MACHINERY S/B - Login' }]).state, 'login')
  assert.equal(isWindowFull(MAIN_FULL.bounds, DISPLAY), true)
  assert.equal(isWindowFull(MAIN_SMALL.bounds, DISPLAY), false)
})

test('BOTP + 小窗口 → 最大化', async () => {
  const { fetchImpl, calls } = fakeBridge([[MAIN_SMALL]])
  const k = createIrsKeeper({ bridgeUrl: 'x', fetchImpl, execImpl: noExec, isBotp: async () => true, log: null })
  const r = await k.tick({ force: true })
  assert.equal(r.action, 'maximized')
  assert.deepEqual(calls.find((a) => a[0] === 'maximize'), ['maximize', '--window-id', 'w-1'])
})

test('BOTP + 已全屏 → 不动', async () => {
  const { fetchImpl, calls } = fakeBridge([[MAIN_FULL]])
  const k = createIrsKeeper({ bridgeUrl: 'x', fetchImpl, execImpl: noExec, isBotp: async () => true, log: null })
  assert.equal((await k.tick({ force: true })).action, 'already_full')
  assert.equal(calls.some((a) => a[0] === 'maximize'), false)
})

test('非 BOTP（店员在用）→ 什么都不做，不最大化', async () => {
  const { fetchImpl, calls } = fakeBridge([[MAIN_SMALL]])
  const k = createIrsKeeper({ bridgeUrl: 'x', fetchImpl, execImpl: noExec, isBotp: async () => false, log: null })
  const r = await k.tick({ force: true })
  assert.equal(r.action, 'none')
  assert.equal(calls.some((a) => a[0] === 'maximize'), false)
})

test('只有登录框（other）→ 不碰', async () => {
  const { fetchImpl, calls } = fakeBridge([[{ app_name: 'irsPOS.exe', id: 'w-9', title: 'Login' }]])
  let spawned = false
  const k = createIrsKeeper({ bridgeUrl: 'x', fetchImpl, execImpl: noExec, autologin: true, spawnImpl: () => { spawned = true }, login: async () => true, isBotp: async () => true, log: null })
  assert.equal((await k.tick({ force: true })).state, 'other')
  assert.equal(spawned, false)
  assert.equal(calls.length, 1)
})

test('IRS 开着时记下程序路径（缓存文件）', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'irsk-'))
  const exe = path.join(dir, 'irsPOS.exe'); writeFileSync(exe, '')
  const cache = path.join(dir, 'irs-exe-path.txt')
  const { fetchImpl } = fakeBridge([[MAIN_FULL]])
  const execImpl = (_c, _a, _o, cb) => cb(null, exe + '\r\n')
  const k = createIrsKeeper({ bridgeUrl: 'x', fetchImpl, exeCacheFile: cache, execImpl, isBotp: async () => true, log: null })
  await k.tick({ force: true })
  assert.equal(readFileSync(cache, 'utf8').trim(), exe)
  assert.equal(k.cachedExe(), exe)
})

test('没开 + 未启用自动登录 → 不启动', async () => {
  const { fetchImpl } = fakeBridge([[]])
  let spawned = false
  const k = createIrsKeeper({ bridgeUrl: 'x', fetchImpl, execImpl: noExec, spawnImpl: () => { spawned = true }, log: null })
  assert.equal((await k.tick({ force: true })).reason, 'autologin_disabled')
  assert.equal(spawned, false)
})

test('没开 + 启用 + 路径已知 → 启动、登录、核实 BOTP、最大化', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'irsk-'))
  const exe = path.join(dir, 'irsPOS.exe'); writeFileSync(exe, '')
  const cache = path.join(dir, 'irs-exe-path.txt'); writeFileSync(cache, exe)
  const { fetchImpl } = fakeBridge([[], [MAIN_SMALL]])
  const spawned = []
  const k = createIrsKeeper({
    bridgeUrl: 'x', fetchImpl, exeCacheFile: cache, autologin: true, execImpl: noExec,
    spawnImpl: (p) => { spawned.push(p); return { unref() {} } },
    login: async () => true, isBotp: async () => true, log: null,
  })
  const r = await k.tick({ force: true })
  assert.deepEqual(spawned, [exe])
  assert.equal(r.action, 'launched_maximized')
})

test('没开 + 登录后不是 BOTP → 报 login_not_botp，不最大化', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'irsk-'))
  const exe = path.join(dir, 'irsPOS.exe'); writeFileSync(exe, '')
  const cache = path.join(dir, 'irs-exe-path.txt'); writeFileSync(cache, exe)
  const { fetchImpl, calls } = fakeBridge([[], [MAIN_SMALL]])
  const k = createIrsKeeper({ bridgeUrl: 'x', fetchImpl, exeCacheFile: cache, autologin: true, execImpl: noExec, spawnImpl: () => ({ unref() {} }), login: async () => true, isBotp: async () => false, log: null })
  assert.equal((await k.tick({ force: true })).action, 'login_not_botp')
  assert.equal(calls.some((a) => a[0] === 'maximize'), false)
})

test('节流：间隔内第二次 tick 跳过', async () => {
  const { fetchImpl } = fakeBridge([[MAIN_FULL]])
  let t = 0
  const k = createIrsKeeper({ bridgeUrl: 'x', fetchImpl, execImpl: noExec, isBotp: async () => true, now: () => t, intervalMs: 60000, log: null })
  await k.tick({})
  t = 1000
  assert.equal((await k.tick({})).skipped, true)
  assert.equal(existsSync('/nonexistent'), false)
})

test('Log Off 后（主窗 + 登录框）→ 不碰、不最大化、不启动', async () => {
  const { fetchImpl, calls } = fakeBridge([[MAIN_SMALL, { app_name: 'irsPOS.exe', id: 'w-2', title: 'THIONG JOO HARDWARE & MACHINERY S/B - Login' }]])
  let spawned = false
  const k = createIrsKeeper({ bridgeUrl: 'x', fetchImpl, execImpl: noExec, autologin: true, spawnImpl: () => { spawned = true }, login: async () => true, isBotp: async () => true, log: null })
  const r = await k.tick({ force: true })
  assert.equal(r.state, 'login')
  assert.equal(spawned, false)
  assert.equal(calls.some((a) => a[0] === 'maximize'), false)
})

test('createBotpLogin：等登录框→点账号框打字→点密码框打字→点 OK→登录框消失 = true', async () => {
  const LOGIN = { app_name: 'irsPOS.exe', id: 'w-L', title: 'THIONG JOO HARDWARE & MACHINERY S/B - Login' }
  const tree = { children: [
    { native_id: { value: 'beUserID' }, children: [{ ref_id: '@s:e2' }, { ref_id: '@s:e3' }] },
    { native_id: { value: 'txtPassword' }, ref_id: '@s:e18', children: [{ ref_id: '@s:e19' }] },
    { native_id: { value: 'btnOK' }, ref_id: '@s:e20' },
  ] }
  let okClicked = false
  const pressed = []
  const call = async (args) => {
    if (args[0] === 'list-windows') return { ok: true, data: okClicked ? [MAIN_FULL] : [LOGIN] }
    if (args[0] === 'snapshot') return { ok: true, data: { tree } }
    if (args[0] === 'get') return { ok: true, data: { value: { x: 100, y: 200, width: 40, height: 20 } } }
    if (args[0] === 'press') { pressed.push(args[1]); return { ok: true } }
    if (args[0] === 'click') { okClicked = args[1] === '@s:e20'; return { ok: true } }
    return { ok: true }
  }
  const login = createBotpLogin({ userId: 'BOTP', password: 'PW12', sleepImpl: async () => {} })
  assert.equal(await login({ call }), true)
  assert.deepEqual(pressed, ['ctrl+a', 'backspace', 'b', 'o', 't', 'p', 'ctrl+a', 'backspace', 'p', 'w', '1', '2'])
})

test('createBotpLogin：没密码 → false（不动界面）', async () => {
  let called = false
  const login = createBotpLogin({ userId: 'BOTP', password: '', sleepImpl: async () => {} })
  assert.equal(await login({ call: async () => { called = true; return { ok: true } } }), false)
  assert.equal(called, false)
})
