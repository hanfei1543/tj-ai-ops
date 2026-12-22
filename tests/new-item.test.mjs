// 新增货品：价格预览/品名纯函数（契约样例）、草稿保留新货行、中英文案、迁移静态检查。
// 数据库行为的断言在 scripts/new-item-dryrun.sql（需连库整段回滚执行）。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { previewPrices, buildItemName, encodeColour, rankSimilar, similarTokens } from '../web/src/lib/core/new-item.js'
import { parseDraft, serializeDraft, snapshotsEqual } from '../web/src/lib/core/po-draft.js'

const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => fs.readFileSync(path.join(repo, p), 'utf8')

test('契约样例：12.35 / 17.00 → GSODY / 21.30 / 12.896', () => {
  assert.deepEqual(previewPrices('12.35', '17.00'), {
    min: '12.35', colourPrice: '12.40', colour: 'GSODY', inv1: '12.896', sp: '17.00', list: '21.30', belowCost: false,
  })
})

test('COLOUR 暗码各写法', () => {
  const enc = (s) => previewPrices(s, '1').colour
  for (const [cost, code] of [['25', 'OSHY'], ['18.8', 'GSVVY'], ['1.9', 'GEY'], ['340', 'LTDSY'], ['1010', 'GZGSY'], ['10.5', 'GSYHX'], ['0.6', 'AX'], ['0.01', 'GX'], ['9999.9', 'EZETESEEY']]) assert.equal(enc(cost), code, cost)
  assert.equal(encodeColour(124000000000n), 'GSODY')
})

test('亏本判断按进到 0.10 的价；List 往上进不受浮点影响', () => {
  assert.equal(previewPrices('12.35', '12.39').belowCost, true)
  assert.equal(previewPrices('12.35', '12.40').belowCost, false)
  assert.equal(previewPrices('1', '0.08').list, '0.10')
  assert.equal(previewPrices('1', '0.800001').list, '1.10')
  assert.equal(previewPrices('1', '2.4').list, '3.00')
})

test('不合法的金额不算、不当 0', () => {
  for (const bad of ['', '0', '-1', '1e3', '1,5', '.5', 'abc', '1.1234567', '9999.91']) assert.equal(previewPrices(bad, '2').colour, null, bad)
  assert.equal(previewPrices('1', '0').list, null)
})

test('品名：大写、压缩空格、小名去重、50 字上限、只收 ASCII', () => {
  assert.deepEqual(buildItemName('  test  new item trial ', 'UNIG'), { description: "TEST NEW ITEM TRIAL 'UNIG'", error: null })
  assert.equal(buildItemName("abc 'unig' 'UNIG'", 'unig').description, "ABC 'UNIG'")
  assert.equal(buildItemName('pipe 2\'', null).description, "PIPE 2'")
  assert.equal(buildItemName('a'.repeat(43), 'UNIG').error, null)
  assert.equal(buildItemName('a'.repeat(44), 'UNIG').error, 'long')
  assert.equal(buildItemName('a'.repeat(51), '').description.length, 51, '超长不截断')
  assert.equal(buildItemName('pipe 1/2\u201d x 3\u2019', '').description, 'PIPE 1/2" X 3\'', '手机弯引号自动换直引号')
  assert.equal(buildItemName('水管', 'A').error, 'ascii')
  assert.equal(buildItemName(" 'UNIG' ", 'UNIG').error, 'empty')
})

test('相近货：分词与排序去重', () => {
  assert.deepEqual(similarTokens('pvc (pipe) 1" x'), ['PVC', 'PIPE'])
  const rows = [{ code: 'a', description: 'PVC GLUE' }, { code: 'b', description: 'PVC PIPE' }, { code: 'b', description: 'PVC PIPE' }]
  assert.deepEqual(rankSimilar(rows, ['PVC', 'PIPE']).map((r) => r.code), ['b', 'a'])
})

test('草稿保留新货行；「新货」标签消失不算改动', () => {
  const item = { id: 'r1', code: '1050006000904', description: 'X', uom: 'UNIT', cost: 12.35, selling_price: 17, isNew: true }
  const snap = { supplier: { id: '', code: 'C17', name: 'n' }, notes: '', lines: [{ lineId: null, item, itemQuery: item.code, qty: '2', unitPrice: '12.35' }] }
  const restored = parseDraft(serializeDraft(snap, { now: 1 })).snapshot
  assert.deepEqual(restored.lines[0].item, item)
  assert.equal(restored.lines[0].unitPrice, '12.35')
  const { isNew, ...plain } = item
  assert.equal(snapshotsEqual(snap, { ...snap, lines: [{ ...snap.lines[0], item: plain }] }), true)
  assert.equal(snapshotsEqual(snap, { ...snap, lines: [{ ...snap.lines[0], qty: '3' }] }), false)
})

test('文案：中英键一致，新增的英文不含中文，用到的键都有', () => {
  const zh = JSON.parse(read('web/src/i18n/zh.json'))
  const en = JSON.parse(read('web/src/i18n/en.json'))
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort())
  for (const [k, v] of Object.entries(en)) {
    if (k.startsWith('newitem.') || k.startsWith('po.err.')) assert.doesNotMatch(v, /[\u3000-\u9fff\uff00-\uffef]/, k)
  }
  const files = ['web/src/components/NewItemModal.tsx', 'web/src/pages/AddItemPage.tsx', 'web/src/pages/TjPoSystemPage.tsx', 'web/src/lib/itemRequestApi.ts', 'web/src/lib/grRpc.ts']
  for (const f of files) for (const m of read(f).matchAll(/\bt\('([a-z][\w.]+)'/g)) assert.ok(zh[m[1]], `${f}: ${m[1]}`)
  for (const s of ['reserved', 'created', 'needs_review', 'cancelled']) assert.ok(zh[`newitem.status.${s}`])
})

test('迁移：类别种子与 tj_gr_api 分支', () => {
  const sql = read('supabase/migrations/20261223b_new_item_requests.sql')
  const codes = [...sql.matchAll(/^ {2}\('(1\d{6})', '/gm)].map((m) => m[1])
  assert.equal(codes.length, 294)
  assert.equal(new Set(codes.map((c) => c.slice(0, 3))).size <= 16, true)
  assert.equal(codes.includes('1111000') || codes.includes('1111100'), false)
  for (const a of ['item_meta', 'item_request_save', 'item_request_list', 'item_request_cancel', 'item_request_for_po', 'item_request_result']) {
    assert.ok(sql.includes(`when '${a}' then`), a)
  }
  // 线上定义里已有的动作一个都不能丢
  for (const a of ['session', 'receipt_list', 'receipt_release', 'task_post_report', 'po_save', 'po_push', 'po_mapping_ack', 'combine_cancel']) {
    assert.ok(sql.includes(`when '${a}' then`), a)
  }
  assert.doesNotMatch(sql, /drop table|^\s*(begin|commit)\s*;/im)
})
