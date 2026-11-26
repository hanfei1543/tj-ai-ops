#!/usr/bin/env node
// 一次性部署脚本：把 20261127_po_mapping_ack.sql 里的 CREATE OR REPLACE FUNCTION
// 逐条 POST 到 Supabase Management API（postgres 身份，tj_preview 隔离 schema）。
import { readFile } from 'node:fs/promises'
import { loadEnvFile } from './lib/env.mjs'

const FILE = process.argv[2] || 'supabase/migrations/20261127_po_mapping_ack.sql'

const env = loadEnvFile()
const pat = env.SUPABASE_ACCESS_TOKEN
const ref = env.SUPABASE_PROJECT_REF
if (!pat || !ref) throw new Error('缺 SUPABASE_ACCESS_TOKEN / SUPABASE_PROJECT_REF')

async function mgmt(sql) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${pat}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  })
  const text = await r.text()
  if (!r.ok) throw new Error(`Management API ${r.status}: ${text.slice(0, 2000)}`)
  return text
}

const content = await readFile(FILE, 'utf8')

// 按顶层 CREATE OR REPLACE FUNCTION 切分；每段剥掉注释行后补分号再执行。
const parts = content.split(/(?=^CREATE OR REPLACE FUNCTION )/m)
const statements = parts
  .map((p) => p.trim())
  .filter((p) => p.startsWith('CREATE OR REPLACE FUNCTION '))

if (statements.length === 0) {
  throw new Error('未在迁移文件里找到任何 CREATE OR REPLACE FUNCTION 语句')
}

console.log(`[deploy] ${FILE}: ${statements.length} 条函数定义`)
for (let i = 0; i < statements.length; i++) {
  let s = statements[i].trim()
  if (!s.endsWith(';')) s += ';'
  const name = s.match(/FUNCTION tj_preview\.([a-z0-9_]+)\(/i)?.[1] || `#${i + 1}`
  try {
    await mgmt(s)
    console.log(`[ok] ${name}`)
  } catch (e) {
    console.error(`[err] ${name}: ${e.message}`)
    process.exit(1)
  }
}
console.log('[deploy] ALL OK')
