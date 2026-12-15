// 改价核对清单（第一阶段只算不改）：前端整理/展示、文案、迁移静态守卫。
// 数据库行为（task_post_report 权限/幂等/覆盖/拒绝路径、receipt_get 带出、旧任务哈希 0 差异）在线上库的「整批试跑后回滚」里验过，
// 结果见 docs/handoffs/price-review.md；这里只守住：纯函数、渲染、中英文文案、迁移文件里的关键约束不被改坏。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import {
  KNOWN_STATUS,
  PRICE_FIELDS,
  attentionReason,
  buildPriceReviewView,
  sameValue,
  summaryParts,
} from '../web/src/lib/core/price-review.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.join(here, '..')
const zh = JSON.parse(fs.readFileSync(path.join(repo, 'web/src/i18n/zh.json'), 'utf8'))
const en = JSON.parse(fs.readFileSync(path.join(repo, 'web/src/i18n/en.json'), 'utf8'))
const report = JSON.parse(fs.readFileSync(path.join(here, 'fixtures/price-review-sample.json'), 'utf8'))

const mkT = (dict) => (id, vars = {}) =>
  String(Object.hasOwn(dict, id) ? dict[id] : id).replace(/\{(\w+)\}/g, (m, k) => (Object.hasOwn(vars, k) ? String(vars[k]) : m))
const tZh = mkT(zh)
const tEn = mkT(en)

// 收货行：和 fixture 里 11 个货一一对应（货名来自收货行，机器人清单里没有货名）
const NAMES = {
  '10001': 'HINGE 3" BRASS',
  '10234': 'PADLOCK 50MM',
  '10567': 'SCREW 4X1 (100PCS)',
  '10890': 'PAINT BRUSH 2"',
  '11002': 'DOOR HANDLE SS',
  '11120': 'CABLE TIE 200MM',
  '11250': 'MASKING TAPE 24MM',
  '11301': 'WALL PLUG 6MM',
  '11302': 'NAIL 2"',
  '20001': 'CEMENT 50KG',
  '11400': 'GLOVES COTTON',
}
const lines = Object.entries(NAMES).map(([code, d], i) => ({ id: `l${i}`, line_no: i + 1, item_code: code, description: d }))
const review = (r = report, extra = {}) => ({ revision: 2, created_at: '2026-12-15T10:21:00Z', updated_at: '2026-12-15T10:25:00Z', size_bytes: 1234, report: r, ...extra })

test('清单整理：摘要数字、三组、货名、不用改的名单', () => {
  const v = buildPriceReviewView(review(), lines)
  assert.ok(v)
  assert.deepEqual(v.counts, { change: 3, attention: 4, rest: 4 })
  assert.deepEqual(summaryParts(v), [
    { kind: 'change', n: 3 },
    { kind: 'attention', n: 4 },
    { kind: 'rest', n: 4 },
  ])
  assert.equal(v.revision, 2)
  assert.equal(v.reviewOnly, true)
  assert.equal(v.grnNo, 'GN26007200')
  assert.equal(v.unreadable, false)
  assert.deepEqual(v.changes.map((c) => c.itemNo), ['10001', '10234', '10567'])
  assert.equal(v.changes[0].name, 'HINGE 3" BRASS')
  assert.deepEqual(v.attention.map((a) => [a.itemNo, a.status]), [
    ['10890', 'skip_multi_uom'],
    ['11002', 'colour_invalid'],
    ['11120', 'skip_sp_mismatch'],
    ['11250', 'skip_negative_margin'],
  ])
  assert.equal(v.attention[1].name, 'DOOR HANDLE SS')
  // 不用改：不在「要改」「要看」里的 4 个（2 个进价没涨 + 2 个不在范围），个数对得上才列名
  assert.equal(v.restListed, true)
  assert.deepEqual(v.rest.map((r) => r.itemNo).sort(), ['11301', '11302', '11400', '20001'])
  assert.equal(v.rest.find((r) => r.itemNo === '20001').name, 'CEMENT 50KG')
})

test('要改价的卡片：旧进价→新进价；九个栏旧→新，变化的标 changed', () => {
  const v = buildPriceReviewView(review(), lines)
  const c = v.changes[0]
  assert.equal(c.oldCost, '1.80')
  assert.equal(c.newCost, '2.10')
  assert.deepEqual(c.colourPrice, { old: '1.90', new: '2.10' })
  assert.deepEqual(c.fields.map((f) => f.label), ['Unit Cost', 'Min. Price', 'Colour', 'List Price', 'SP 1', 'SP 2', 'SP 3', 'INV Price 1', 'INV Price 2'])
  assert.deepEqual(PRICE_FIELDS.map((f) => f.key), ['unitCost', 'minPrice', 'colour', 'list', 'sp1', 'sp2', 'sp3', 'inv1', 'inv2'])
  const f = Object.fromEntries(c.fields.map((x) => [x.key, x]))
  assert.deepEqual([f.colour.old, f.colour.new, f.colour.changed], ['GEY', 'OGY', true])
  assert.deepEqual([f.list.old, f.list.new], ['3.125', '3.50'])
  assert.deepEqual([f.inv1.old, f.inv1.new], ['1.976', '2.184'])
  assert.equal(c.fields.every((x) => x.changed), true) // 这条九个栏全变
  assert.equal(c.changedCount, 9)
  // 金额始终是字符串，不被转成数字
  for (const x of c.fields) assert.equal(typeof x.old, 'string')
})

test('sameValue：数字按十进制数值比（2.50 = 2.5），文本按原样比', () => {
  assert.equal(sameValue('2.50', '2.5'), true)
  assert.equal(sameValue('2.50', '2.51'), false)
  assert.equal(sameValue('0.00', '0'), true)
  assert.equal(sameValue('GEY', 'GEY '), true)
  assert.equal(sameValue('GEY', 'gey'), false)
  assert.equal(sameValue('', ''), true)
  assert.equal(sameValue(null, ''), true)
  assert.equal(sameValue('-1.0', '-1'), true)
})

test('原因文案：中文用机器人原文，英文按状态码映射，未知状态码回退原文', () => {
  const a = report.list.attention.find((x) => x.status === 'colour_invalid')
  assert.equal(attentionReason(a, 'zh', tZh), a.reason)
  assert.match(attentionReason(a, 'en', tEn), /Colour code looks mistyped/)
  const sp = report.list.attention.find((x) => x.status === 'skip_sp_mismatch')
  assert.match(attentionReason(sp, 'zh', tZh), /4\.50\/4\.80\/4\.50/) // 中文保留具体数字
  assert.match(attentionReason(sp, 'en', tEn), /SP 1 \/ SP 2 \/ SP 3 are not the same/)
  // 未知状态码：两种语言都回退显示机器人原文
  const unknown = { status: 'skip_something_new', reason: '这是将来新加的情形' }
  assert.equal(attentionReason(unknown, 'en', tEn), '这是将来新加的情形')
  assert.equal(attentionReason(unknown, 'zh', tZh), '这是将来新加的情形')
  // 未知状态码又没有原文：显示状态码本身，不空白
  assert.equal(attentionReason({ status: 'weird_code' }, 'en', tEn), 'weird_code')
  // 已知状态码但机器人没给原文：中文用人话兜底
  assert.equal(attentionReason({ status: 'skip_multi_uom' }, 'zh', tZh), '这个货有多个单位，暂不自动改')
  assert.equal(attentionReason({}, 'zh', tZh), tZh('gr.price.reason.unknown'))
})

test('容错：缺字段/类型不对/垃圾内容都不抛错，也不让区块崩', () => {
  const garbage = [
    undefined, null, 0, 'x', [], {}, { report: null }, { report: 'oops' }, { report: [] },
    review({}), review({ list: 'garbage' }), review({ list: [] }), review({ list: { changes: 'x', attention: 5, summary: 7 } }),
    review({ list: { changes: [null, 1, 'a', [], {}, { itemNo: '' }, { itemNo: 5 }], attention: [null, {}, { status: 3 }, { itemNo: 'A1' }] } }),
    review({ schema: 99, mode: {}, generated_at: [], grn_no: {}, list: { summary: { total: 'many', change: -1, needAttention: 1.5 } } }),
    { revision: 'x', report: { list: { changes: [{ itemNo: '1', oldValues: 'bad', newValues: [] }] } } },
  ]
  for (const g of garbage) {
    assert.doesNotThrow(() => {
      const v = buildPriceReviewView(g, lines)
      if (v) summaryParts(v)
    }, JSON.stringify(g))
  }
  // 非对象/没有 report → 不显示区块
  for (const g of [undefined, null, 0, 'x', [], {}, { report: null }, { report: 'oops' }]) assert.equal(buildPriceReviewView(g, lines), null)
  // 报告有但认不出 list → 区块显示「格式看不懂」，不是空白也不是崩溃
  assert.equal(buildPriceReviewView(review({ list: 'garbage' }), lines).unreadable, true)
  // lines 乱传也不抛
  for (const l of [undefined, null, 'x', [null, 1, {}], [{ item_code: 5 }]]) assert.doesNotThrow(() => buildPriceReviewView(review(), l))
})

test('容错：只有扁平的「旧 → 新」文本（没有 oldValues/newValues）也能显示；缺货名不影响', () => {
  const flat = review({ schema: 'tj.gr.price_review.v1', list: { summary: { change: 1 }, changes: [{ itemNo: '77', newCost: '9.90', colour: 'A → B', sp1: '1.00 → 1.20', list: '1.25 → 1.50', inv1: '2.000 → 2.080', colourPrice: '9.00 → 9.90' }] } })
  const v = buildPriceReviewView(flat, [])
  const c = v.changes[0]
  assert.equal(c.name, '')
  assert.equal(c.newCost, '9.90')
  assert.deepEqual(c.fields.map((f) => f.key), ['colour', 'list', 'sp1', 'inv1'])
  assert.deepEqual(c.fields.find((f) => f.key === 'sp1'), { key: 'sp1', label: 'SP 1', old: '1.00', new: '1.20', changed: true })
  assert.deepEqual(c.colourPrice, { old: '9.00', new: '9.90' })
})

test('不用改的名单：个数对不上（一张收货单分成多个任务）就只显示个数，不张冠李戴', () => {
  const extra = [...lines, { item_code: '99999', description: '别的任务里的货' }]
  const v = buildPriceReviewView(review(), extra)
  assert.equal(v.counts.rest, 4)
  assert.equal(v.restListed, false)
  assert.deepEqual(v.rest, [])
})

test('模式不是 review_only 时不再说「还没有改 IRS」', () => {
  assert.equal(buildPriceReviewView(review({ ...report, mode: 'applied' }), lines).reviewOnly, false)
  assert.equal(buildPriceReviewView(review({ ...report, mode: undefined }), lines).reviewOnly, true)
})

test('摘要：全 0 时不拼出空句子；缺 summary 时用清单长度', () => {
  const none = buildPriceReviewView(review({ list: { summary: { total: 0, change: 0, noChange: 0, notApplicable: 0, needAttention: 0 }, changes: [], attention: [] } }), [])
  assert.deepEqual(summaryParts(none), [])
  const noSummary = buildPriceReviewView(review({ list: { changes: report.list.changes, attention: report.list.attention } }), lines)
  assert.deepEqual(noSummary.counts, { change: 3, attention: 4, rest: 4 })
})

test('文案：gr.price.* 中英文成对，占位符一致；每个已知状态码都有人话', () => {
  const keys = Object.keys(zh).filter((k) => k.startsWith('gr.price.'))
  assert.ok(keys.length >= 30)
  for (const k of keys) {
    assert.ok(typeof en[k] === 'string' && en[k], `英文缺 ${k}`)
    const ph = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join(',')
    assert.equal(ph(zh[k]), ph(en[k]), `占位符不一致 ${k}`)
  }
  for (const k of Object.keys(en).filter((k) => k.startsWith('gr.price.'))) assert.ok(zh[k], `中文缺 ${k}`)
  for (const s of KNOWN_STATUS) assert.ok(zh[`gr.price.reason.${s}`] && en[`gr.price.reason.${s}`], `缺状态码文案 ${s}`)
  // 九个栏名保持 IRS 画面上的英文叫法：不放进 i18n（不会被翻译）
  assert.equal(keys.some((k) => /Unit Cost|List Price/.test(zh[k])), false)
  assert.match(zh['gr.price.note'], /试算.*还没有改 IRS/)
  assert.match(en['gr.price.note'], /trial calculation.*not been changed/)
})

// ---- 渲染：把真实的 React 组件打包后服务端渲染（需要 web/node_modules 里的 esbuild/react） ----
const webRequire = createRequire(path.join(repo, 'web/package.json'))
let esbuild = null
try {
  esbuild = webRequire('esbuild')
  webRequire.resolve('react-dom/server')
} catch {
  esbuild = null
}

async function loadRenderer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'price-review-render-'))
  const entry = path.join(dir, 'entry.tsx')
  fs.writeFileSync(
    entry,
    `import React from 'react'\nimport { renderToStaticMarkup } from 'react-dom/server'\n` +
      `import Section from ${JSON.stringify(path.join(repo, 'web/src/components/PriceReviewSection.tsx'))}\n` +
      `export const render = (props: any) => renderToStaticMarkup(React.createElement(Section, props))\n`,
  )
  const out = path.join(dir, 'out.cjs')
  await esbuild.build({
    entryPoints: [entry],
    outfile: out,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    jsx: 'automatic',
    nodePaths: [path.join(repo, 'web/node_modules')],
    alias: { '@': path.join(repo, 'web/src') },
    logLevel: 'silent',
  })
  const mod = createRequire(import.meta.url)(out)
  return { render: mod.render, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) }
}

test('渲染（中文）：一句话摘要 + 试算说明 + 三组 + 变化高亮', { skip: !esbuild && '缺 web/node_modules（esbuild/react）' }, async () => {
  const { render, cleanup } = await loadRenderer()
  try {
    const tasks = [{ id: 't1', status: 'verified', price_review: review() }]
    const html = render({ tasks, lines, tr: tZh, lang: 'zh' })
    assert.match(html, /改价核对/)
    assert.match(html, /3 个货要涨价，4 个要你看一下，4 个不用改/)
    assert.match(html, /目前只是试算，还没有改 IRS。/)
    // 要改价的：货号货名、旧进价→新进价、九个栏
    assert.match(html, /要改价的（3）/)
    assert.match(html, /10001[\s\S]*HINGE 3&quot; BRASS/)
    for (const label of ['Unit Cost', 'Min. Price', 'Colour', 'List Price', 'SP 1', 'SP 2', 'SP 3', 'INV Price 1', 'INV Price 2']) assert.ok(html.includes(label), label)
    assert.ok(html.includes('GEY') && html.includes('OGY') && html.includes('2.184'))
    assert.match(html, /data-changed="yes"/)
    // 需要你看的：中文显示机器人原因
    assert.match(html, /需要你看的（4）/)
    assert.ok(html.includes('COLOUR 代号疑似打错，需人工更正。'))
    assert.ok(html.includes('DOOR HANDLE SS'))
    // 不用改的：默认折叠（<details> 没有 open 属性），只列货号货名
    assert.match(html, /<details[^>]*data-group="rest"/)
    assert.doesNotMatch(html, /<details[^>]*open/)
    assert.match(html, /不用改的（4）/)
    assert.ok(html.includes('CEMENT 50KG') && html.includes('11301'))
    // 不能出现「undefined」「NaN」「[object Object]」
    assert.doesNotMatch(html, /undefined|NaN|\[object Object\]/)
  } finally {
    cleanup()
  }
})

test('渲染（英文）：状态码映射成英文，未知状态码回退原文；没数据不渲染', { skip: !esbuild && '缺 web/node_modules（esbuild/react）' }, async () => {
  const { render, cleanup } = await loadRenderer()
  try {
    const withUnknown = review({
      ...report,
      list: { ...report.list, attention: [...report.list.attention, { itemNo: '12345', status: 'skip_brand_new', reason: '新的情形原文' }] },
    })
    const html = render({ tasks: [{ id: 't1', price_review: withUnknown }], lines, tr: tEn, lang: 'en' })
    assert.match(html, /This is only a trial calculation\. IRS has not been changed\./)
    assert.match(html, /Please check/)
    assert.ok(html.includes('This item has more than one unit, so it is not changed automatically.'))
    assert.ok(html.includes('The Colour code looks mistyped. Please correct it in IRS.'))
    assert.ok(!html.includes('COLOUR 代号疑似打错，需人工更正。'))
    assert.ok(html.includes('新的情形原文')) // 未知状态码：回退机器人原文
    assert.match(html, /No change needed \(4\)/)
    // 没有任何任务带清单 / 清单是垃圾：整个区块不出现
    assert.equal(render({ tasks: [{ id: 'a', status: 'verified' }], lines, tr: tEn, lang: 'en' }), '')
    assert.equal(render({ tasks: [{ id: 'a', price_review: { revision: 1, report: 'junk' } }], lines, tr: tEn, lang: 'en' }), '')
    assert.equal(render({ tasks: [], lines: [], tr: tEn, lang: 'en' }), '')
    // 报告认不出：显示提示而不是白屏
    const bad = render({ tasks: [{ id: 'a', price_review: review({ list: 'garbage' }) }], lines, tr: tEn, lang: 'en' })
    assert.match(bad, /not recognised/)
  } finally {
    cleanup()
  }
})

// ---- 迁移静态守卫：别让后人把关键约束改没了 ----
test('迁移文件：关键约束与「不碰哈希函数」', () => {
  const mig = fs.readFileSync(path.join(repo, 'supabase/migrations/20261215b_gr_price_review.sql'), 'utf8')
  const code = mig.replace(/^--.*$/gm, '')
  assert.match(code, /create table if not exists tj_preview\.tj_gr_task_reports/i)
  assert.match(code, /enable row level security/i)
  assert.match(code, /revoke all on table tj_preview\.tj_gr_task_reports from public, anon, authenticated, service_role/i)
  assert.match(code, /primary key \(task_id, kind\)/i)
  assert.match(code, /require_role\(array\['executor'\]\)/)
  assert.match(code, /t\.status <> 'verified'/)
  assert.match(code, /tj\.gr\.price_review\.v1/)
  assert.match(code, /524288/)
  assert.match(code, /on conflict \(task_id, kind\) do update/i)
  assert.match(code, /revision = r\.revision \+ 1/)
  assert.match(code, /'task_post_report', \(v_roles && array\['executor'\]\)/)
  assert.match(code, /when 'task_post_report' then/)
  assert.match(code, /'po_ack', exists/) // tj_gr_api 以线上定义为底：没有丢线上已有的 po_ack 探针
  assert.match(code, /revoke all on function tj_preview\.tj_gr_task_post_report\(jsonb\) from public, anon, authenticated, service_role/i)
  assert.doesNotMatch(code, /drop (table|column|function)/i)
  assert.doesNotMatch(code, /\bbegin;|\bcommit;/i)
  // 硬约束：这些函数一个都不能被本迁移重定义
  for (const fn of ['tj_gr_task_canonical', 'tj_gr_task_scope', 'tj_gr_verify_evidence', 'tj_gr_event_hash', 'tj_gr_event_canonical', 'tj_gr_task_payload', 'tj_gr_po_root', 'tj_gr_task_result']) {
    assert.doesNotMatch(code, new RegExp(`(create|replace)[^;]*function tj_preview\\.${fn}\\b`, 'i'), fn)
  }
  // 展示路径只搬运 jsonb，不解析 report 内部（脏数据不会让详情页打不开）
  const show = code.slice(code.indexOf('tj_gr_task_reports_json(p_task_id uuid)'), code.indexOf('create or replace function tj_preview.tj_gr_task_post_report'))
  assert.doesNotMatch(show, /::(int|integer|numeric|uuid|date|timestamptz)\b/)
  // 依赖前一个迁移（event_json 以带 print_barcode_qty 的版本为底）
  assert.match(code, /PRICE_REVIEW_MIGRATION_ORDER/)
  assert.match(code, /'print_barcode_qty', l\.print_barcode_qty/)
})

test('tjPoExcel.ts 保持不变（交给 PAD 的机器接口）', () => {
  // 这个守卫只看文件里没有本功能的痕迹；真正的「相对 origin/main diff 为空」由提交前的 git diff 核对
  const src = fs.readFileSync(path.join(repo, 'web/src/lib/tjPoExcel.ts'), 'utf8')
  assert.doesNotMatch(src, /price_review|gr\.price/)
})
