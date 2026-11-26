// Wiring proof: the PO heartbeat the deployed helper writes makes the worker's
// real isReady() true.
//
// Change 1 of the auto-PO chain is exactly this: the helper's PO heartbeat
// declares po_enter/po_commit/po_ipc_expiry, so po-worker-core's gate stops
// refusing every po_enter/po_commit. This test executes the deployed helper
// file (the single implementation) and then asks the real adapter, not a model
// of it. No worker is started, no queue is touched, no IRS window is opened.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createPoPadAdapter } from '../scripts/windows/gr-worker/po-pad-adapter.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const HELPER = path.resolve(
  HERE,
  '../private/stage30/session-prep/unified-build/stage31-po-gr-ipc/artifacts/ipc/tj-ipc-helper.mjs',
)

function runPrepare(root) {
  const r = spawnSync(process.execPath, [HELPER, 'prepare', '--root', root, '--channel', 'po'], {
    encoding: 'utf8',
    env: { ...process.env, TJ_IPC_ALLOW_TEST_ROOTS: '1', TJ_IPC_TEST_ROOTS: root },
  })
  assert.equal(r.status, 0, `helper prepare failed: ${r.stderr}`)
  return JSON.parse(r.stdout.trim().split('\n').pop())
}

test('helper PO heartbeat declares the three capabilities the worker requires, and nothing more', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'po-hb-'))
  try {
    const out = runPrepare(root)
    assert.equal(out.status, 'NONE', 'an empty queue must be NONE, not an error')
    assert.equal(out.dispatcher_prep_only, true)

    const hb = JSON.parse(readFileSync(path.join(root, 'po-heartbeat.json'), 'utf8'))
    assert.equal(hb.schema, 'tj.po.pad_ipc.heartbeat.v1')
    assert.equal(hb.dispatcher_prep_only, true, 'the helper itself still performs no business action')
    assert.deepEqual(hb.capabilities, {
      po_enter: true,
      po_commit: true,
      po_ipc_expiry: true,
      dispatcher_claim: true,
    })
    assert.equal('saved_claim' in hb, false)
    assert.equal('business_action_performed_by_helper' in hb, false)

    // The real worker gate, against the real heartbeat the helper wrote.
    const pad = createPoPadAdapter({ connected: true, ipcDir: root })
    assert.equal(pad.isReady(), true, 'the worker must see a ready PO runner now')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('the readiness flip is caused by the capability fields, not by the file existing', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'po-hb-'))
  try {
    runPrepare(root)
    const file = path.join(root, 'po-heartbeat.json')
    const pad = createPoPadAdapter({ connected: true, ipcDir: root })
    assert.equal(pad.isReady(), true)

    // Same heartbeat, one capability withdrawn: the worker must go back to
    // not-ready. A connection (or a fresh file) alone never means ready.
    const hb = JSON.parse(readFileSync(file, 'utf8'))
    hb.capabilities.po_commit = false
    writeFileSync(file, JSON.stringify(hb))
    assert.equal(pad.isReady(), false)

    assert.equal(createPoPadAdapter({ connected: false, ipcDir: root }).isReady(), false,
      'isReady must stay false without a live PAD connection')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
