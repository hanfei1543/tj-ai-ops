import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const entry = fileURLToPath(new URL('../scripts/windows/gr-worker/worker.mjs', import.meta.url))
function fakeEnv(root, extra='') {
  const file = path.join(root, 'isolated.env')
  writeFileSync(file, `TJ_SUPABASE_URL=http://127.0.0.1:1\nTJ_SUPABASE_ANON_KEY=isolated-fake\nTJ_GR_EXECUTOR_EMAIL=isolated@example.invalid\nTJ_GR_EXECUTOR_PASSWORD=isolated-fake\nTJ_GR_QUEUE_DIR=${path.join(root,'gr')}\nTJ_GR_PAD_CONNECTED=false\nTJ_GR_POLL_MS=1\n${extra}`)
  return file
}
test('入口必须显式提供共享桌面锁路径，否则在扫描/建队列之前拒绝', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'tj-entry-lock-'))
  try {
    const env = fakeEnv(root)
    const r = spawnSync(process.execPath, [entry, '--once', '--env', env], { encoding:'utf8', timeout:2000 })
    assert.equal(r.status, 1, r.stdout+r.stderr)
    assert.match(r.stdout+r.stderr, /TJ_WORKER_LOCK_FILE/)
    assert.equal(existsSync(path.join(root,'gr')), false)
  } finally { rmSync(root, { recursive:true, force:true }) }
})
test('常驻模式发现既有暂停必须失败退出，不得存活空转', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'tj-entry-halted-'))
  try {
    const lock = path.join(root, 'desktop.lock')
    writeFileSync(`${lock}.halt.json`, '{"reason":"isolated-halt"}')
    const env = fakeEnv(root, `TJ_WORKER_LOCK_FILE=${lock}\n`)
    const r = spawnSync(process.execPath, [entry, '--loop', '--env', env], { encoding:'utf8', timeout:2000 })
    assert.equal(r.error, undefined, '不能超时：halted 常驻必须自行退出')
    assert.equal(r.status, 1, r.stdout+r.stderr)
    assert.match(r.stdout+r.stderr, /WORKER_HALTED/)
    assert.equal(existsSync(lock), false)
  } finally { rmSync(root, { recursive:true, force:true }) }
})
