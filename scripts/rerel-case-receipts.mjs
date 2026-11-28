#!/usr/bin/env node
// 对 3 张收货单重新 receipt_release（PO 映射完成后，release 会产 GOODS_RECEIVE 任务 → worker 录 GRN）。
// 复用 create-test-order.mjs 的 tohgl 登录 + tj_gr_api 调用方式。
import { readFileSync } from 'node:fs'

const URL = 'https://isbazmkdoxmmavhhubzy.supabase.co'
const anon = readFileSync('web/.env.local', 'utf8').match(/VITE_SUPABASE_ANON_KEY=(.+)/)?.[1]?.trim()
if (!anon) throw new Error('缺 anon key')

const RECEIPTS = [
  { event_no: 'GR-20261128-393fb6bc', id: '79bb426b-913a-4d3e-9ade-f1fbf5e39ea9' },
  { event_no: 'GR-20261128-46def8a3', id: 'd6abc10e-b64d-4d74-9244-5ff0e9f9e21f' },
  { event_no: 'GR-20261128-473c2aa5', id: '7286b2e5-7fa1-473a-94f4-17b3e29a994f' },
]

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

const lj = await login('tohgl@tj-preview.internal', 'thiongjoo888')
if (!lj.access_token) { console.error('tohgl 登录失败'); process.exit(1) }
const tok = lj.access_token
console.log('tohgl 登录 OK')

for (const rc of RECEIPTS) {
  const rel = await rpc(tok, 'receipt_release', { id: rc.id })
  const ev = rel.body?.event ?? rel.body
  console.log(`[${rc.event_no}] HTTP ${rel.status} status=${ev?.status} irs_po_no=${ev?.irs_po_no ?? rel.body?.irs_po_no ?? ''} tasks=${JSON.stringify(rel.body?.tasks ?? []).slice(0, 200)}`)
}

console.log('=== re-release 完成 ===')
