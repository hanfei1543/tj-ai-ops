// Worker 入口接线冒烟：真实 worker.mjs 可加载；--help 正常；缺配置时 fail-closed 退出 1。
// 不启动常驻循环、不联网、不碰真实队列。
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ENTRY = path.join(HERE, '..', 'scripts', 'windows', 'gr-worker', 'worker.mjs')

test('worker.mjs --help：退出 0 并打印用法（入口可加载）', () => {
  const r = spawnSync(process.execPath, [ENTRY, '--help'], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /usage: node worker\.mjs/)
})

test('worker.mjs --once 缺配置：退出 1，错误信息点名缺失环境变量（不启动队列）', () => {
  const r = spawnSync(process.execPath, [ENTRY, '--once', '--env', path.join(HERE, 'no-such.env')], { encoding: 'utf8' })
  assert.equal(r.status, 1)
  assert.match(r.stdout + r.stderr, /缺 TJ_SUPABASE_URL/)
})
