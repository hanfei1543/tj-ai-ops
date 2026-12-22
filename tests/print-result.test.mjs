// 打印结果显示：纯函数宽松解析、排序、中英文文案齐全、迁移只认两种报告。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { printItems, printNeedsAttention, doneReceipts } from '../web/src/lib/core/print-result.js'

const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => fs.readFileSync(path.join(repo, p), 'utf8')

test('printItems：正常、没开/没填不显示、脏数据不抛', () => {
  const r = printItems({ grn: { state: 'printed', pages: 1, printer: 'Canon' }, barcode: { state: 'unsure', wanted: 3 } })
  assert.deepEqual(r.map((x) => [x.kind, x.state, x.pages, x.wanted]), [['grn', 'printed', 1, null], ['barcode', 'unsure', null, 3]])
  assert.deepEqual(printItems({ grn: { state: 'off' }, barcode: { state: 'none' } }), [])
  for (const bad of [null, undefined, 1, 'x', [], { grn: 5, barcode: { state: {} } }, { grn: { state: 'printed', pages: '9' } }]) assert.doesNotThrow(() => printItems(bad))
  assert.equal(printNeedsAttention({ grn: { state: 'failed' } }), true)
  assert.equal(printNeedsAttention({ grn: { state: 'sent' } }), false)
})

test('doneReceipts：只留 IRS 已开好的，新的在前，不改原数组', () => {
  const ev = [{ id: 1, robot: null }, { id: 2, robot: { irs_grn_no: 'A', verified_at: '2026-12-01' } }, { id: 3, robot: { irs_grn_no: 'B', verified_at: '2026-12-22' } }, { id: 4 }]
  assert.deepEqual(doneReceipts(ev).map((e) => e.id), [3, 2])
  assert.deepEqual(ev.map((e) => e.id), [1, 2, 3, 4])
  assert.deepEqual(doneReceipts(undefined), [])
})

test('文案：每种状态中英文都有', () => {
  for (const f of ['zh', 'en']) {
    const m = JSON.parse(read(`web/src/i18n/${f}.json`))
    for (const k of ['gr.print.no_record', 'gr.print.kind.grn', 'gr.print.kind.barcode', 'gr.print.pages', 'gr.print.labels', 'gr.print.hint.failed', 'gr.print.hint.unsure', 'gr.list.tab.all', 'gr.list.tab.done', 'gr.list.empty_done', 'gr.list.done_at', ...['printed', 'sent', 'unsure', 'failed'].map((s) => `gr.print.state.${s}`)]) assert.ok(m[k], `${f} ${k}`)
  }
})

test('迁移：报告种类与 schema 对应', () => {
  const s = read('supabase/migrations/20261223_gr_print_result.sql')
  assert.match(s, /not in \('price_review', 'print_result'\)/)
  assert.match(s, /'tj\.gr\.' \|\| v_kind \|\| '\.v1'/)
  assert.doesNotMatch(s, /create table|drop /i)
})
