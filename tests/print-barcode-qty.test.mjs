// 登记收货「打印 barcode 张数」：表单规则 + 任务 payload 透明性（不改哈希、旧 worker/派单器照收）+ 迁移静态守卫。
// 背景：一行货收 2000 个可能只需打印 2 张；没填=0=不打印。张数不进被哈希的 scope/快照，
// 只作为 payload 独立顶层键 print_barcode，所以现役 worker / PAD / 派单器对它透明。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import {
  MAX_PRINT_BARCODE_QTY,
  parsePrintBarcodeQty,
  validateReceiptForm,
  buildReceiptSavePayload,
} from '../web/src/lib/core/gr-form.js'
import { canonicalTaskPayloadFromPayload } from '../web/src/lib/core/receipt-tasks.js'
import { validateOutboxRow, buildDispatchEnvelope } from '../scripts/gr-dispatch-core.mjs'
import { validateEnvelope } from '../scripts/windows/gr-worker/worker-core.mjs'
import { buildTaskPayload, buildOutboxRow } from './helpers/gr-task-fixture.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.join(here, '..')
const sha = (s) => createHash('sha256').update(String(s)).digest('hex')

const PO = 'a1000000-0000-4000-8000-000000000001'
const POL = 'a2000000-0000-4000-8000-000000000001'
const LINE = 'a4000000-0000-4000-8000-000000000001'

function formLine(extra = {}) {
  return {
    id: LINE,
    line_no: 1,
    item_code: '00101',
    description: 'HINGE',
    uom: 'UNIT',
    unit_price: '2.5',
    ordered_qty: '2000',
    accepted_qty: '2000',
    note: '',
    source_allocations: [{ po_header_id: PO, po_line_id: POL, accepted_qty: '2000' }],
    ...extra,
  }
}
const header = {
  invoice_no: 'INV-1',
  delivery_order_no: '',
  receive_date: '2026-12-15',
  invoice_date: null,
  checked_by: 'Staff',
  note: '',
}

test('parsePrintBarcodeQty：空/未填=0；0..9999 纯数字整数；其余拒绝（不取整、不吞负号）', () => {
  assert.equal(MAX_PRINT_BARCODE_QTY, 9999)
  for (const raw of [undefined, null, '', '   ']) assert.deepEqual(parsePrintBarcodeQty(raw), { ok: true, value: 0 })
  assert.deepEqual(parsePrintBarcodeQty('2'), { ok: true, value: 2 })
  assert.deepEqual(parsePrintBarcodeQty(' 7 '), { ok: true, value: 7 })
  assert.deepEqual(parsePrintBarcodeQty('0009'), { ok: true, value: 9 })
  assert.deepEqual(parsePrintBarcodeQty(9999), { ok: true, value: 9999 })
  for (const bad of ['10000', '-1', '2.5', '1e3', 'abc', '٣', '99999999999', true, {}, []]) {
    assert.equal(parsePrintBarcodeQty(bad).ok, false, `应拒绝 ${JSON.stringify(bad)}`)
  }
})

test('校验：打印张数不合法 → 该行报错并带行号；留空/合法值不报错；与实收数量无关（收 2000 只打 2）', () => {
  const ok = validateReceiptForm({ header, lines: [formLine({ print_barcode_qty: '2' })] })
  assert.equal(ok.ok, true)
  assert.equal(ok.canSubmit, true)
  const blank = validateReceiptForm({ header, lines: [formLine({ print_barcode_qty: '' })] })
  assert.equal(blank.ok, true)
  const missing = validateReceiptForm({ header, lines: [formLine()] }) // 旧结构：没有该字段
  assert.equal(missing.ok, true)
  const bad = validateReceiptForm({ header, lines: [formLine({ print_barcode_qty: '10000' })] })
  assert.equal(bad.ok, false)
  assert.equal(bad.canSubmit, false)
  assert.ok(bad.errors.some((e) => e.path === 'lines[0].print_barcode_qty'))
  assert.match(bad.errors.find((e) => e.path === 'lines[0].print_barcode_qty').message, /9999/)
})

test('payload：print_barcode_qty 以整数传给 receipt_save；没填=0；非法直接抛错', () => {
  const base = { receiptId: 'b0000000-0000-4000-8000-000000000001', revision: 0, selectedPoIds: [PO], header }
  const p = buildReceiptSavePayload({ ...base, lines: [formLine({ print_barcode_qty: '2' })] })
  assert.strictEqual(p.lines[0].print_barcode_qty, 2)
  assert.strictEqual(p.lines[0].accepted_qty, '2000') // 数量口径不受影响
  const blank = buildReceiptSavePayload({ ...base, lines: [formLine({ print_barcode_qty: '' })] })
  assert.strictEqual(blank.lines[0].print_barcode_qty, 0)
  const old = buildReceiptSavePayload({ ...base, lines: [formLine()] })
  assert.strictEqual(old.lines[0].print_barcode_qty, 0)
  assert.throws(
    () => buildReceiptSavePayload({ ...base, lines: [formLine({ print_barcode_qty: '2.5' })] }),
    /9999/,
  )
})

// ---- 对现役 worker / 派单器透明 ------------------------------------------------

const PRINT = {
  schema: 'tj.gr.print_barcode.v1',
  total: 2,
  lines: [{ line_id: LINE, line_no: 1, item_code: '00101', print_qty: 2 }],
}

test('哈希白名单：顶层 print_barcode 不改 payload_sha256（JS canonical 与 SQL canonical 同口径）', () => {
  const { payload, payloadSha256 } = buildTaskPayload()
  const withPrint = { ...payload, print_barcode: PRINT }
  assert.equal(sha(canonicalTaskPayloadFromPayload(withPrint)), payloadSha256)
  // 即使有人把张数也塞进 scope 行，哈希同样不变（白名单只认固定字段）——这只是证明白名单性质，实现不这么做
  const sneaky = structuredClone(withPrint)
  sneaky.scope.lines[0].print_barcode_qty = 5
  assert.equal(sha(canonicalTaskPayloadFromPayload(sneaky)), payloadSha256)
})

test('派单器 + worker-core：带 print_barcode 的任务照常通过校验，字段原样带到 worker/PAD', () => {
  const row = buildOutboxRow({ payload: { print_barcode: PRINT }, row: { mock_only: false }, task: { mock_only: false } })
  const item = validateOutboxRow(row) // 校验 payload_sha256 / event_payload_sha256 复算、source_refs 覆盖
  const env = buildDispatchEnvelope(item)
  assert.deepEqual(env.task.payload.print_barcode, PRINT)
  const accepted = validateEnvelope(env, 0, { allowReal: true })
  assert.equal(accepted.payload_sha256, row.payload_sha256)
  assert.deepEqual(accepted.payload.print_barcode, PRINT)
  // 旧任务没有该键：同样通过（视为 0）
  const legacy = buildOutboxRow({ row: { mock_only: false }, task: { mock_only: false } })
  assert.equal('print_barcode' in legacy.payload, false)
  validateEnvelope(buildDispatchEnvelope(validateOutboxRow(legacy)), 0, { allowReal: true })
})

// ---- 迁移文件静态守卫 ------------------------------------------------------------

const mig = fs.readFileSync(path.join(repo, 'supabase/migrations/20261215_gr_print_barcode_qty.sql'), 'utf8')
const defined = [...mig.matchAll(/create or replace function\s+tj_preview\.(\w+)/gi)].map((m) => m[1])

test('迁移：只改这四个函数；哈希/校验相关函数一个都不碰（旧任务重算必然 0 差异）', () => {
  assert.deepEqual(
    [...defined].sort(),
    ['tj_gr_event_json', 'tj_gr_receipt_save', 'tj_gr_task_payload', 'tj_gr_task_print_barcode'],
  )
  for (const forbidden of [
    'tj_gr_task_canonical',
    'tj_gr_task_scope',
    'tj_gr_verify_evidence',
    'tj_gr_event_kv',
    'tj_gr_event_snapshot_json',
    'tj_gr_event_hash',
  ]) {
    assert.equal(defined.includes(forbidden), false, `${forbidden} 不得出现在本迁移`)
  }
})

test('迁移：幂等 + 向后兼容（加列 if not exists、默认 0、范围约束、helper 撤权、payload 顶层键）', () => {
  assert.match(mig, /add column if not exists print_barcode_qty integer not null default 0/i)
  assert.match(mig, /check \(print_barcode_qty between 0 and 9999\)/i)
  assert.match(mig, /revoke all on function tj_preview\.tj_gr_task_print_barcode\(uuid, uuid\)\s+from public, anon, authenticated, service_role/i)
  assert.doesNotMatch(mig, /drop (table|column|function)/i)
  assert.doesNotMatch(mig, /\bbegin;|\bcommit;/i)
  // payload：独立顶层键，不进 scope
  assert.match(mig, /jsonb_build_object\('print_barcode', v_print\)/)
  const scopeBlock = mig.slice(mig.indexOf("'scope', pg_catalog.jsonb_build_object("), mig.indexOf("'source_refs', v_source_refs"))
  assert.doesNotMatch(scopeBlock, /print/i)
  // 没填 = 整键省略
  assert.match(mig, /when v_print is null then '\{\}'::jsonb/)
  // receipt_save 缺省 = 0，非法 GR_VALIDATION
  assert.match(mig, /v_print := 0;/)
  assert.match(mig, /\^\[0-9\]\{1,9\}\$/)
})

test('文案：中英文都有打印 barcode 张数的 4 个 key', () => {
  const zh = JSON.parse(fs.readFileSync(path.join(repo, 'web/src/i18n/zh.json'), 'utf8'))
  const en = JSON.parse(fs.readFileSync(path.join(repo, 'web/src/i18n/en.json'), 'utf8'))
  for (const k of ['gr.form.print_qty', 'gr.form.print_qty_placeholder', 'gr.val.print_qty', 'gr.detail.col.print_qty']) {
    assert.ok(zh[k] && en[k], `缺文案 ${k}`)
  }
  assert.match(en['gr.form.print_qty'], /Barcode labels to print/)
  assert.match(zh['gr.val.print_qty'], /\{max\}/)
  assert.match(en['gr.val.print_qty'], /\{max\}/)
})
