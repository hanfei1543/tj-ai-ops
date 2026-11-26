#!/usr/bin/env node
// worker 真机部署：推改后的 po-worker-core.mjs / worker.mjs 到 Windows，
// 更新 manifest.json（新 sha256 + version bump），然后 worker_ctl verify/deploy/restart。
import { readFile } from 'node:fs/promises'
import crypto from 'node:crypto'

const BRIDGE = 'http://127.0.0.1:9000'
const WORKER_GR_DIR = 'C:\\TJ_STAGE29\\worker\\scripts\\windows\\gr-worker'
const MANIFEST_PATH = 'C:\\TJ_STAGE29\\worker\\manifest.json'

const FILES = [
  { local: 'scripts/windows/gr-worker/po-worker-core.mjs', rel: 'scripts/windows/gr-worker/po-worker-core.mjs' },
  { local: 'scripts/windows/gr-worker/worker.mjs', rel: 'scripts/windows/gr-worker/worker.mjs' },
]

async function post(body, timeoutMs = 120000) {
  const controller = new AbortController()
  const t = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const r = await fetch(BRIDGE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal })
    const text = await r.text()
    return { status: r.status, text }
  } finally {
    clearTimeout(t)
  }
}

function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex') }

async function bridgeRead(path) {
  const r = await post({ read: path })
  if (r.status !== 200) throw new Error(`read ${path} HTTP ${r.status}: ${r.text}`)
  const j = JSON.parse(r.text)
  if (!j.ok || !j.b64) throw new Error(`read ${path} failed: ${r.text}`)
  return Buffer.from(j.b64, 'base64')
}

async function bridgeWrite(path, buf) {
  const r = await post({ write: { path, b64: buf.toString('base64') } })
  if (r.status !== 200) throw new Error(`write ${path} HTTP ${r.status}: ${r.text}`)
  const j = JSON.parse(r.text)
  if (!j.ok) throw new Error(`write ${path} failed: ${r.text}`)
  return j
}

async function workerCtl(action, extra = '') {
  const args = ['worker_ctl', action]
  if (extra) args.push(extra)
  const r = await post({ args })
  if (r.status !== 200) throw new Error(`worker_ctl ${action} HTTP ${r.status}: ${r.text}`)
  const j = JSON.parse(r.text)
  return j
}

// 1) 读本地改后文件，推送到 Windows
const pushed = {}
for (const f of FILES) {
  const buf = await readFile(f.local)
  const sha = sha256(buf)
  const winPath = `${WORKER_GR_DIR}\\${f.rel.split('/').pop()}`
  const res = await bridgeWrite(winPath, buf)
  pushed[f.rel] = { sha, size: res.size }
  console.log(`[push] ${f.rel} -> ${winPath} sha=${sha} size=${res.size}`)
}

// 2) 读 Windows 端 manifest，替换两个文件 sha256 + version bump
const manifestBuf = await bridgeRead(MANIFEST_PATH)
const manifest = JSON.parse(manifestBuf.toString('utf8'))
const oldVersion = manifest.version
for (const f of manifest.files) {
  if (pushed[f.path]) {
    f.sha256 = pushed[f.path].sha
    console.log(`[manifest] ${f.path}: ${f.sha256}`)
  }
}
manifest.version = String(Number(oldVersion) + 1)
console.log(`[manifest] version ${oldVersion} -> ${manifest.version}`)

// 3) 推更新后的 manifest
await bridgeWrite(MANIFEST_PATH, Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'))
console.log(`[push] manifest.json version=${manifest.version}`)

// 4) verify
const v = await workerCtl('verify')
const vOut = v.out ? JSON.parse(v.out) : v
console.log(`[verify] manifest_ok=${vOut.manifest_ok} good=${vOut.manifest_good} bad=${JSON.stringify(vOut.manifest_bad)} version=${vOut.worker_version}`)
if (vOut.manifest_ok !== true) {
  console.error('[verify] FAILED:', JSON.stringify(vOut.manifest_bad))
  process.exit(1)
}

// 5) deploy（备份 + 校验）
const d = await workerCtl('deploy')
console.log(`[deploy] deploy_ok=${d.out ? JSON.parse(d.out).deploy_ok : '?'} out=${d.out || ''} err=${d.err || ''}`)

// 6) restart
const r = await workerCtl('restart')
console.log(`[restart] out=${r.out || ''} err=${r.err || ''}`)
console.log('[deploy-worker] ALL OK')
