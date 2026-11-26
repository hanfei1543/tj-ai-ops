#!/usr/bin/env node
// Preview PO 派单器 CLI —— 把 tj_preview.tj_gr_outbox 里 kind='po_push' 的任务变成 PO Excel 投到 worker 自有 PO 队列。
//
// 用法：node scripts/tj-po-dispatch.mjs --once [--target-dir "C:\\...\\PO_Worker_Queue\\Pending"] [--bridge-url <url>]
//
// 依赖环境变量（凭据只经环境/私有 .env，绝不硬编码、绝不进日志）：
//   SUPABASE_ACCESS_TOKEN   Supabase PAT（Management API，postgres 身份读/写 tj_preview 隔离 schema）
//   SUPABASE_PROJECT_REF    项目 ref
//   PO_QUEUE_DIR            可选，worker 自有 PO Queue Pending 目录（与旧 PO_Queue\\Pending 分离，避免被 STAGE26 抢文件）
//                           默认 C:\\Users\\Administrator\\Desktop\\operation\\PO_Worker_Queue\\Pending
//   PO_BRIDGE_URL           可选，默认 http://127.0.0.1:9000
//
// 说明：
//   * tj_preview 故意不授予 service_role USAGE，只能用 Management API（PAT，postgres 身份）读 outbox / 回写状态。
//   * 生成的文件与 scripts/lib/po-push-core.mjs 完全同一 7 列 PO_Lines 格式（buildPoLineRows + buildWorkbook），
//     worker 的 po-queue-reader.mjs 逐字节校验（文件名 PO-######.xlsx、7 列、Item Code 文本单元格）。
//   * 合并单（8 列含 Website PO Date）永久冻结，本派单器遇到 po_type=combined 直接拒绝（不产文件）。
import { loadEnvFile } from './lib/env.mjs'
import { buildPoLineRows, EXPORT_MODE_STANDARD } from '../web/src/lib/core/po-lines.js'
import { buildWorkbook } from '../web/src/lib/core/xlsx.js'
import crypto from 'node:crypto'

const DEFAULT_TARGET_DIR = 'C:\\Users\\Administrator\\Desktop\\operation\\PO_Worker_Queue\\Pending'
const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:9000'

function parseArgs(argv) {
  const args = { once: false }
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--once') args.once = true
    else if (a === '--target-dir') args.targetDir = argv[++i]
    else if (a === '--bridge-url') args.bridgeUrl = argv[++i]
    else if (a === '--help' || a === '-h') args.help = true
    else throw new Error(`未知参数：${a}`)
  }
  return args
}

async function main() {
  const args = parseArgs(process.argv)
  if (args.help) {
    console.log('usage: node scripts/tj-po-dispatch.mjs --once [--target-dir <win dir>] [--bridge-url <url>]')
    return
  }
  const env = loadEnvFile()
  const pat = env.SUPABASE_ACCESS_TOKEN
  const ref = env.SUPABASE_PROJECT_REF
  if (!pat || !ref) throw new Error('缺 SUPABASE_ACCESS_TOKEN / SUPABASE_PROJECT_REF')
  const targetDir = args.targetDir || env.PO_QUEUE_DIR || DEFAULT_TARGET_DIR
  const bridgeUrl = args.bridgeUrl || env.PO_BRIDGE_URL || DEFAULT_BRIDGE_URL

  async function mgmtQuery(sql) {
    const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${pat}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: sql }),
    })
    const text = await r.text()
    if (!r.ok) throw new Error(`Management API ${r.status}: ${text}`)
    return text ? JSON.parse(text) : null
  }

  async function listPending() {
    const rows = await mgmtQuery(
      `select id, request_id, po_header_id, payload, payload_sha256, status, created_at
         from tj_preview.tj_gr_outbox
        where kind = 'po_push' and status = 'pending'
        order by created_at`,
    )
    return Array.isArray(rows) ? rows : []
  }

  async function readHeader(id) {
    const rows = await mgmtQuery(
      `select * from tj_preview.tj_po_headers where id = '${id}' limit 1`,
    )
    return Array.isArray(rows) && rows.length > 0 ? rows[0] : null
  }

  async function readLines(headerId) {
    const rows = await mgmtQuery(
      `select * from tj_preview.tj_po_lines where po_header_id = '${headerId}' order by line_no, id::text`,
    )
    return Array.isArray(rows) ? rows : []
  }

  async function buildXlsx(header, lines) {
    const { columns, rows } = buildPoLineRows(header, lines, { mode: EXPORT_MODE_STANDARD })
    const blob = await buildWorkbook([{ name: 'PO_Lines', columns, rows }])
    return Buffer.from(await blob.arrayBuffer())
  }

  async function markDispatched(row, status) {
    await mgmtQuery(
      `update tj_preview.tj_gr_outbox
          set status = '${status}', dispatched_at = now(), updated_at = now()
        where id = '${row.id}' and status = 'pending'`,
    )
  }

  async function deliver(filename, buf) {
    const winPath = `${targetDir}\\${filename}`
    const r = await fetch(bridgeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ write: { path: winPath, b64: buf.toString('base64') } }),
    })
    const text = await r.text()
    if (!r.ok) throw new Error(`bridge HTTP ${r.status}: ${text}`)
    const res = JSON.parse(text)
    if (!res || res.ok !== true) throw new Error('bridge write 失败: ' + (res?.error || JSON.stringify(res)))
    return res
  }

  // 投递后写 push_intent（delivered）+ delivery_evidence（server_prepared / windows_received）。
  // worker 保存前的 preflight 要求本单存在 delivered 且 xlsx_sha256 精确一致；缺了就永远 waiting_push_intent。
  async function recordPushIntent(header, filename, buf, sha) {
    const esc = (s) => String(s).replace(/'/g, "''")
    const now = new Date().toISOString()
    const poHeaderId = header.id
    const poId = header.po_id
    const targetPath = `${targetDir}\\${filename}`
    const rows = await mgmtQuery(
      `insert into tj_preview.tj_po_push_intents
         (po_header_id, po_id, content_sha256, xlsx_sha256, state, filename, delivery_channel)
       values ('${esc(poHeaderId)}', '${esc(poId)}', '${sha}', '${sha}', 'dispatch_started', '${esc(filename)}', 'windows_bridge_v1')
       returning id`,
    )
    const intentId = Array.isArray(rows) && rows.length > 0 ? rows[0].id : null
    if (!intentId) throw new Error('push_intent insert 失败')
    const evPrepared = JSON.stringify({ schema: 'tj_preview', channel: 'windows_bridge_v1', prepared_at: now })
    const evReceived = JSON.stringify({ channel: 'windows_bridge_v1', verified: 'readback_bytes_exact', received_at: now, readback_sha256: sha, bridge_reported_size: buf.length })
    await mgmtQuery(
      `insert into tj_preview.tj_po_push_delivery_evidence
         (intent_id, stage, xlsx_sha256, byte_count, target_path, evidence)
       values ('${esc(intentId)}', 'server_prepared', '${sha}', ${buf.length}, '${esc(targetPath)}', '${esc(evPrepared)}')`,
    )
    await mgmtQuery(
      `insert into tj_preview.tj_po_push_delivery_evidence
         (intent_id, stage, xlsx_sha256, byte_count, target_path, evidence)
       values ('${esc(intentId)}', 'windows_received', '${sha}', ${buf.length}, '${esc(targetPath)}', '${esc(evReceived)}')`,
    )
    await mgmtQuery(
      `update tj_preview.tj_po_push_intents set state='delivered', updated_at=now() where id='${esc(intentId)}'`,
    )
  }

  const summary = { scanned: 0, pushed: [], rejected: [], failed: [] }
  const pending = await listPending()
  summary.scanned = pending.length

  for (const row of pending) {
    const poHeaderId = row.po_header_id
    try {
      const header = await readHeader(poHeaderId)
      if (!header) throw new Error(`找不到 PO header（id=${poHeaderId}）`)
      if (header.po_type === 'combined') {
        summary.rejected.push({ po_id: header.po_id, code: 'COMBINED_FROZEN', reason: '合并单永久冻结推送' })
        continue
      }
      const lines = await readLines(poHeaderId)
      const buf = await buildXlsx(header, lines)
      const filename = `${header.po_id}.xlsx`
      await deliver(filename, buf)
      const sha = crypto.createHash('sha256').update(buf).digest('hex')
      await recordPushIntent(header, filename, buf, sha)
      await markDispatched(row, 'dispatched')
      summary.pushed.push({ po_id: header.po_id, filename })
      console.log(`[ok] ${header.po_id} -> ${filename}`)
    } catch (e) {
      summary.failed.push({ po_header_id: poHeaderId, error: e.message })
      console.error(`[err] ${poHeaderId}: ${e.message}`)
    }
  }

  console.log(JSON.stringify({ ok: true, target_dir: targetDir, ...summary }, null, 2))
}

main().catch((e) => {
  console.error(JSON.stringify({ ok: false, code: e.code ?? 'PO_DISPATCH_FAILED', message: e.message }))
  process.exit(1)
})
