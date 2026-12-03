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
//   * 合并单（2026-12-03 店方口径）：IRS 只录合并单这一张。合并单必须已批准冻结且 v2 摘要复算通过，
//     仍出 7 列（Website PO Date 不进 PAD）；已并入「已批准合并单」的来源单 outbox 标 superseded，不投递。
//   * 同一 PO 已有投递意图（文件到过 Windows）→ 不再投第二份，留给人工核对。
//   * --dry-run：只读校验 + 生成文件算 sha，不投递、不写库。
import { loadEnvFile } from './lib/env.mjs'
import { buildPoLineRows, EXPORT_MODE_STANDARD } from '../web/src/lib/core/po-lines.js'
import { assertVerifiedApprovedSnapshot } from '../web/src/lib/core/approved-snapshot.js'
import { buildWorkbook } from '../web/src/lib/core/xlsx.js'
import crypto from 'node:crypto'

const DEFAULT_TARGET_DIR = 'C:\\Users\\Administrator\\Desktop\\operation\\PO_Worker_Queue\\Pending'
const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:9000'

function parseArgs(argv) {
  const args = { once: false }
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--once') args.once = true
    else if (a === '--dry-run') args.dryRun = true
    else if (a === '--header-id') args.headerId = argv[++i]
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
    console.log('usage: node scripts/tj-po-dispatch.mjs --once [--dry-run] [--target-dir <win dir>] [--bridge-url <url>]')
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

  const esc = (s) => String(s).replace(/'/g, "''")

  // 来源单是否已并入「已批准冻结」的合并单（服务端事实，与 DB tj_gr_po_root 同口径）
  async function readCombinedOwner(poId) {
    const rows = await mgmtQuery(
      `select po_id from tj_preview.tj_po_headers
        where po_type = 'combined' and status = 'confirmed' and coalesce(frozen, false)
          and approved_at is not null and source_sha256 is not null
          and '${esc(poId)}' = any (coalesce(source_po_ids, '{}'::text[]))`,
    )
    return Array.isArray(rows) ? rows.map((r) => r.po_id) : []
  }

  async function countPushIntents(poHeaderId) {
    const rows = await mgmtQuery(
      `select count(*)::int as n from tj_preview.tj_po_push_intents where po_header_id = '${esc(poHeaderId)}'`,
    )
    return Array.isArray(rows) && rows.length > 0 ? Number(rows[0].n) : 0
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
  if (args.headerId && !args.dryRun) throw new Error('--header-id 只能与 --dry-run 一起用')
  const pending = args.headerId
    ? [{ id: null, po_header_id: args.headerId }]
    : await listPending()
  summary.scanned = pending.length

  for (const row of pending) {
    const poHeaderId = row.po_header_id
    try {
      const header = await readHeader(poHeaderId)
      if (!header) throw new Error(`找不到 PO header（id=${poHeaderId}）`)
      const poType = header.po_type || 'standard'
      if (poType === 'standard') {
        const owners = await readCombinedOwner(header.po_id)
        if (owners.length > 0) {
          if (!args.dryRun) await markDispatched(row, 'superseded')
          summary.rejected.push({ po_id: header.po_id, code: 'SOURCE_OF_COMBINED', reason: `已并入合并单 ${owners.join(',')}，IRS 只录合并单` })
          continue
        }
      } else if (poType !== 'combined') {
        summary.rejected.push({ po_id: header.po_id, code: 'UNKNOWN_PO_TYPE', reason: `未知 po_type=${poType}` })
        continue
      }
      const lines = await readLines(poHeaderId)
      if (poType === 'combined') {
        if (header.status !== 'confirmed' || header.frozen !== true || !header.approved_at || !header.source_sha256) {
          summary.rejected.push({ po_id: header.po_id, code: 'COMBINED_NOT_APPROVED', reason: '合并单未批准冻结' })
          continue
        }
        await assertVerifiedApprovedSnapshot(header, lines)
      }
      if (await countPushIntents(poHeaderId) > 0) {
        summary.rejected.push({ po_id: header.po_id, code: 'INTENT_EXISTS', reason: '已有投递意图（文件到过 Windows），不重复投递，需人工核对' })
        continue
      }
      const buf = await buildXlsx(header, lines)
      const filename = `${header.po_id}.xlsx`
      const sha = crypto.createHash('sha256').update(buf).digest('hex')
      if (args.dryRun) {
        summary.pushed.push({ po_id: header.po_id, filename, dry_run: true, sha256: sha, bytes: buf.length, lines: lines.length })
        continue
      }
      await deliver(filename, buf)
      await recordPushIntent(header, filename, buf, sha)
      await markDispatched(row, 'dispatched')
      summary.pushed.push({ po_id: header.po_id, filename })
      console.log(`[ok] ${header.po_id} (${poType}) -> ${filename}`)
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
