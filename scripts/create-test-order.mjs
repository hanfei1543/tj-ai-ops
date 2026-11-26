#!/usr/bin/env node
// 建测试单并 release 触发 po_push（auto PO→auto GR 链的第一段）。
// 用 tohgl（approver/staff）账号走 tj_gr_api：po_save → receipt_save → submit → approve → release。
// release 时 PO 缺 mapping → 状态 waiting_mapping + 产 po_push outbox 任务。
import { readFileSync } from 'node:fs'
import crypto from 'node:crypto'

const URL = 'https://isbazmkdoxmmavhhubzy.supabase.co'
const anon = readFileSync('web/.env.local', 'utf8').match(/VITE_SUPABASE_ANON_KEY=(.+)/)?.[1]?.trim()
if (!anon) throw new Error('缺 anon key')

const SUPPLIER = '4000/A25'
const ITEM = '1050006000757'
const QTY = '10'
const PRICE = '16.40'
const RECEIVE_DATE = '2026-11-26'

async function login(email, password) {
  const r = await fetch(URL + '/auth/v1/token?grant_type=password', {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: anon },
    body: JSON.stringify({ email, password }),
  })
  return r.json()
}
async function rpc(token, action, data) {
  const r = await fetch(URL + '/rest/v1/rpc/tj_gr_api', {
    method: 'POST',
    headers: { apikey: anon, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'Content-Profile': 'tj_preview' },
    body: JSON.stringify({ p_action: action, p_data: data }),
  })
  const t = await r.text()
  let j; try { j = JSON.parse(t) } catch { j = { raw: t } }
  return { status: r.status, body: j }
}
function fail(step, res) {
  console.error(`[FAIL] ${step}: HTTP ${res.status} ${JSON.stringify(res.body).slice(0, 800)}`)
  process.exit(1)
}

const lj = await login('tohgl@tj-preview.internal', 'thiongjoo888')
if (!lj.access_token) { console.error('tohgl 登录失败'); process.exit(1) }
const tok = lj.access_token
console.log('tohgl 登录 OK')

// 1) po_save 建 PO
const po = await rpc(tok, 'po_save', {
  request_id: 'po-' + Date.now(),
  supplier_code: SUPPLIER,
  supplier_name: 'A25 Test Supplier',
  website_po_date: RECEIVE_DATE,
  notes: null,
  created_by: 'tohgl',
  lines: [{ line_no: 1, item_code: ITEM, description: 'Test Item', uom: 'UNIT', qty: QTY, unit_price: PRICE }],
})
if (po.status !== 200) fail('po_save', po)
const poHeaderId = po.body.id
const poLineId = po.body.lines[0].id
const poId = po.body.po_id
console.log(`[po_save] po_id=${poId} po_header_id=${poHeaderId} po_line_id=${poLineId} status=${po.body.status}`)

// 2) receipt_save 建收货单（来源分配到此 PO）
const receiptId = crypto.randomUUID()
const receiptLineId = crypto.randomUUID()
const save = await rpc(tok, 'receipt_save', {
  id: receiptId,
  revision: 0,
  po_ids: [poHeaderId],
  invoice_no: 'INV-' + Date.now(),
  delivery_order_no: 'DO-' + Date.now(),
  receive_date: RECEIVE_DATE,
  invoice_date: null,
  checked_by: 'tohgl',
  note: 'auto PO→GR 联调测试单',
  lines: [{
    id: receiptLineId,
    line_no: 1,
    item_code: ITEM,
    description: 'Test Item',
    uom: 'UNIT',
    unit_price: PRICE,
    ordered_qty: QTY,
    accepted_qty: QTY,
    note: '',
    source_allocations: [{ po_header_id: poHeaderId, po_line_id: poLineId, accepted_qty: QTY }],
  }],
})
if (save.status !== 200) fail('receipt_save', save)
const receiptEvent = save.body.event ?? save.body
console.log(`[receipt_save] receipt_id=${receiptEvent.id} revision=${receiptEvent.revision} status=${receiptEvent.status}`)

// 3) receipt_submit
const sub = await rpc(tok, 'receipt_submit', { id: receiptEvent.id, revision: receiptEvent.revision })
if (sub.status !== 200) fail('receipt_submit', sub)
const subEvent = sub.body.event ?? sub.body
console.log(`[receipt_submit] revision=${subEvent.revision} status=${subEvent.status}`)

// 4) receipt_approve
const app = await rpc(tok, 'receipt_approve', { id: receiptEvent.id, revision: subEvent.revision, allow_exceptions: false, review_note: 'auto 联调' })
if (app.status !== 200) fail('receipt_approve', app)
const appEvent = app.body.event ?? app.body
console.log(`[receipt_approve] status=${appEvent.status}`)

// 5) receipt_release（缺 mapping → waiting_mapping + po_push）
const rel = await rpc(tok, 'receipt_release', { id: receiptEvent.id })
if (rel.status !== 200) fail('receipt_release', rel)
const relEvent = rel.body.event ?? rel.body
console.log(`[receipt_release] status=${relEvent.status} missing_mappings=${JSON.stringify(rel.body.missing_mappings ?? [])} tasks=${JSON.stringify(rel.body.tasks ?? []).slice(0, 200)}`)

console.log('=== 测试单已就绪 ===')
console.log(JSON.stringify({ po_id: poId, po_header_id: poHeaderId, po_line_id: poLineId, receipt_id: receiptEvent.id, receipt_line_id: receiptLineId, status: relEvent.status }, null, 2))
