#!/usr/bin/env node
// 推送整个 node_modules（含嵌套 node_modules + dist）到 Windows worker node_modules。
// 不用「依赖闭包」收集——嵌套依赖因版本冲突会被 hoist 到顶层（如 core-util-is），
// 闭包收集会漏掉这些 hoist 包；直接遍历整个 node_modules 最可靠。
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

const BRIDGE = 'http://127.0.0.1:9000'
const NODE_MODULES = 'node_modules'
const TARGET_ROOT = 'C:\\\\TJ_STAGE29\\\\worker\\\\scripts\\\\windows\\\\gr-worker\\\\node_modules'

// 不能跳过 'dist'（uuid/async 等入口在 dist/）和 'node_modules'（嵌套依赖）。
const SKIP_DIRS = new Set(['test', 'tests', '.github', 'docs', 'examples', 'benchmark', 'coverage'])
const SKIP_EXT = new Set(['.map', '.ts', '.md', '.txt', '.d.ts', '.markdown', '.yml', '.yaml'])
const KEEP_EXT = new Set(['.js', '.json', '.cjs', '.mjs'])

async function bridgeWrite(winPath, buf) {
  const r = await fetch(BRIDGE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ write: { path: winPath, b64: buf.toString('base64') } }) })
  const j = JSON.parse(await r.text())
  if (!j.ok) throw new Error(`write ${winPath}: ${j.error || 'fail'}`)
}

function collectFiles() {
  const files = []
  function walk(dir) {
    let entries
    try { entries = readdirSync(dir) } catch { return }
    for (const e of entries) {
      const full = path.join(dir, e)
      let st
      try { st = statSync(full) } catch { continue }
      if (st.isDirectory()) {
        if (!SKIP_DIRS.has(e)) walk(full)
      } else {
        const ext = path.extname(e).toLowerCase()
        if (!KEEP_EXT.has(ext) || SKIP_EXT.has(ext)) continue
        files.push({ abs: full, rel: path.relative(NODE_MODULES, full).replace(/\\/g, '/'), size: st.size })
      }
    }
  }
  walk(NODE_MODULES)
  return files
}

async function main() {
  const files = collectFiles()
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
