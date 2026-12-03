import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createIrsSessionGate, writeSessionState, invalidateSessionState } from '../scripts/windows/gr-worker/irs-session-gate.mjs'

function fixture(t, { hour = 21, minute = 0, env = {}, state = {}, windows } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tj-session-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sessionFile = path.join(dir, 'irs-session.json')
  const date = new Date(2026, 11, 3, hour, minute)
  const data = { schema: 'tj.irs.session.v1', user: 'BOTP', at: date.toISOString(), pid: 123,
    process_instance: 'windows-proc-v1:123:456', source: 'operator-verified', ...state }
  writeFileSync(sessionFile, JSON.stringify(data))
  const wins = windows || [{ id: 'w-1', app_name: 'irsPOS.exe', pid: 123, process_instance: data.process_instance,
    title: 'THIONG JOO HARDWARE & MACHINERY S/B', minimized: false, visible: true }]
  const calls = []
  const fetchImpl = async (_url, opts) => {
    const { args } = JSON.parse(opts.body); calls.push(args)
    assert.deepEqual(args, ['list-windows', '--app', 'irsPOS.exe'])
    return { ok: true, json: async () => ({ ok: true, out: JSON.stringify({ ok: true, data: wins }) }) }
  }
  const gate = createIrsSessionGate({ env, bridgeUrl: 'http://bridge', now: () => date, sessionFile, fetchImpl })
  return { gate, sessionFile, date, data, wins, calls }
}

test('fresh BOTP session in local window permits entry without screenshot', async (t) => {
  const f = fixture(t)
  assert.equal(await f.gate(), true)
  assert.equal(f.calls.length, 1)
})

for (const [hour, minute, expected] of [[19,59,false],[20,0,true],[23,59,true],[0,0,true],[2,59,true],[3,0,false],[12,0,false]]) {
  test(`local cross-midnight boundary ${hour}:${minute} => ${expected}`, async (t) => {
    assert.equal(await fixture(t, { hour, minute }).gate(), expected)
  })
}
test('custom daytime window is start-inclusive/end-exclusive', async (t) => {
  for (const [hour, expected] of [[8,false],[9,true],[16,true],[17,false]]) {
    assert.equal(await fixture(t, { hour, env: { TJ_IRS_WINDOW_START:'09:00', TJ_IRS_WINDOW_END:'17:00' } }).gate(), expected)
  }
})
for (const [name, mutate] of [
  ['expired', f => { f.data.at = new Date(f.date.getTime() - 43200001).toISOString() }],
  ['future', f => { f.data.at = new Date(f.date.getTime() + 1).toISOString() }],
  ['wrong user', f => { f.data.user = 'STAFF' }],
  ['bad date', f => { f.data.at = 'bad' }],
  ['missing instance', f => { delete f.data.process_instance }],
  ['wrong schema', f => { f.data.schema = 'other' }],
  ['unknown source', f => { f.data.source = 'guessed' }],
]) {
  test(`rejects session ${name}`, async (t) => {
    const f = fixture(t); mutate(f); writeFileSync(f.sessionFile, JSON.stringify(f.data))
    assert.equal(await f.gate(), false)
  })
}
test('max age inclusive boundary and override', async (t) => {
  const f = fixture(t, { env: { TJ_IRS_SESSION_MAX_AGE_MS: '100' } })
  f.data.at = new Date(f.date.getTime() - 100).toISOString()
  writeFileSync(f.sessionFile, JSON.stringify(f.data)); assert.equal(await f.gate(), true)
  f.data.at = new Date(f.date.getTime() - 101).toISOString()
  writeFileSync(f.sessionFile, JSON.stringify(f.data)); assert.equal(await f.gate(), false)
})
test('same PID but different process instance fails', async (t) => {
  const f = fixture(t); f.wins[0].process_instance = 'windows-proc-v1:changed'
  assert.equal(await f.gate(), false)
})
test('login dialog invalidates evidence even after dialog disappears', async (t) => {
  const f = fixture(t); f.wins.push({ title: 'THIONG JOO - Login' })
  assert.equal(await f.gate(), false); f.wins.pop()
  assert.equal(await f.gate(), false)
})
for (const mode of ['missing', 'bad JSON']) {
  test(`session file ${mode} fails closed`, async (t) => {
    const f = fixture(t)
    if (mode === 'missing') rmSync(f.sessionFile); else writeFileSync(f.sessionFile, '{bad')
    assert.equal(await f.gate(), false)
  })
}
test('enforce=false bypasses time only, not session evidence', async (t) => {
  const f = fixture(t, { hour: 12, env: { TJ_IRS_WINDOW_ENFORCE: 'false' } })
  assert.equal(await f.gate(), true); rmSync(f.sessionFile)
  assert.equal(await f.gate(), false)
})
for (const mutation of [w => { w.minimized = true }, w => { w.title = 'Other' }, w => { w.visible = false }, w => { delete w.minimized }]) {
  test('unavailable main window fails closed', async (t) => {
    const f = fixture(t); mutation(f.wins[0]); assert.equal(await f.gate(), false)
  })
}
test('malformed policies fail closed', async (t) => {
  for (const env of [{TJ_IRS_WINDOW_START:'25:00'}, {TJ_IRS_WINDOW_END:'3:00'},
    {TJ_IRS_WINDOW_START:'03:00'}, {TJ_IRS_SESSION_MAX_AGE_MS:'NaN'}, {TJ_IRS_SESSION_MAX_AGE_MS:'-1'}]) {
    assert.equal(await fixture(t, {env}).gate(), false)
  }
})
test('bridge exceptions and malformed envelopes fail closed', async (t) => {
  const f = fixture(t)
  for (const fetchImpl of [async () => {throw new Error('offline')}, async () => ({ok:false}),
    async () => ({ok:true,json:async()=>({ok:true,out:'bad'})})]) {
    const gate = createIrsSessionGate({now:()=>f.date,sessionFile:f.sessionFile,fetchImpl})
    assert.equal(await gate(), false)
  }
})
test('write and invalidate evidence tools roundtrip', async (t) => {
  const f = fixture(t); rmSync(f.sessionFile)
  const state = writeSessionState({...f.data, source:'self-login', sessionFile:f.sessionFile})
  assert.equal(state.schema,'tj.irs.session.v1'); assert.equal(await f.gate(),true)
  invalidateSessionState('operator-request', {sessionFile:f.sessionFile})
  invalidateSessionState('already-missing', {sessionFile:f.sessionFile})
  assert.equal(await f.gate(), false)
  assert.throws(()=>writeSessionState({...f.data,user:'STAFF',sessionFile:f.sessionFile}))
})
