#!/usr/bin/env node
// 递归收集 exceljs 完整依赖闭包，推送到 Windows worker node_modules。
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

const BRIDGE = 'http://127.0.0.1:9000'
const NODE_MODULES = 'node_modules'
const TARGET_ROOT = 'C:\\TJ_STAGE29\\worker\\scripts\\windows\\gr-worker\\node_modules'

const SKIP_DIRS = new Set(['test', 'tests', 'dist', '.github', 'docs', 'examples', 'benchmark', 'coverage', 'node_modules'])
const SKIP_EXT = new Set(['.map', '.ts', '.md', '.txt', '.d.ts', '.markdown', '.yml', '.yaml'])

function readPkg(pkg) {
  const p = path.join(NODE_MODULES, pkg, 'package.json')
  try { return JSON.parse(readFileSync(p, 'utf8')) } catch { return null }
}

// 递归收集依赖闭包
function collectClosure(roots) {
  const seen = new Set()
  const queue = [...roots]
  while (queue.length) {
    const pkg = queue.shift()
    if (seen.has(pkg)) continue
    const p = readPkg(pkg)
    if (!p) continue
    seen.add(pkg)
    const deps = p.dependencies || {}
    for (const [name, ver] of Object.entries(deps)) {
      const scoped = name.startsWith('@')
      const resolved = scoped ? name : name
      if (!seen.has(resolved)) queue.push(resolved)
    }
  }
  return [...seen]
}

function collectFiles(pkgs) {
  const out = []
  for (const pkg of pkgs) {
    const dir = path.join(NODE_MODULES, pkg)
    if (!exists(dir)) continue
    for (const [root, dirs, files] of walk(dir)) {
      for (const f of files) {
        const ext = path.extname(f).toLowerCase()
        if (SKIP_EXT.has(ext)) continue
        if (!['.js', '.json', '.cjs', '.mjs'].includes(ext)) continue
        const abs = path.join(root, f)
        out.push({ abs, rel: path.relative(NODE_MODULES, abs).replace(/\\/g, '/'), size: statSync(abs).size })
      }
    }
  }
  return out
}

function exists(p) { try { statSync(p); return true } catch { return false } }
function* walk(dir) {
  const dirs = []; const files = []
  for (const e of readdirSync(dir)) {
    const full = path.join(dir, e); const st = statSync(full)
    if (st.isDirectory()) { if (!SKIP_DIRS.has(e)) dirs.push(e) } else files.push(e)
  }
  yield [dir, dirs, files]
  for (const d of dirs) yield* walk(path.join(dir, d))
}

async function bridgeWrite(winPath, buf) {
  const r = await fetch(BRIDGE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ write: { path: winPath, b64: buf.toString('base64') } }) })
  const j = JSON.parse(await r.text())
  if (!j.ok) throw new Error(`write ${winPath}: ${j.error || 'fail'}`)
}

async function main() {
  const pkgs = collectClosure(['exceljs'])
  console.log('依赖闭包包数:', pkgs.length)
  const files = collectFiles(pkgs)
  const total = files.reduce((s, f) => s + f.size, 0)
  console.log(`文件数 ${files.length}，${(total / 1024 / 1024).toFixed(2)} MB`)

  const CONCURRENCY = 20
  let idx = 0, done = 0, failed = 0
  const errors = []
  async function worker() {
    while (idx < files.length) {
      const f = files[idx++]
      try { await bridgeWrite(`${TARGET_ROOT}\\${f.rel.replace(/\//g, '\\')}`, readFileSync(f.abs)); done++ }
      catch (e) { failed++; if (errors.length <= 10) errors.push(`${f.rel}: ${e.message}`) }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()))
  console.log(`完成：${done} 成功 / ${failed} 失败`)
  if (failed) { errors.forEach((e) => console.error('  ' + e)); process.exit(1) }
  console.log('ALL OK')
}
main().catch((e) => { console.error(e); process.exit(1) })
