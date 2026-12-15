// PO 编辑器本机草稿（localStorage）纯函数测试
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DRAFT_VERSION,
  draftKey,
  normalizeSnapshot,
  snapshotsEqual,
  isBlankSnapshot,
  serializeDraft,
  parseDraft,
  getLocalStorage,
  loadDraft,
  saveDraft,
  clearDraft,
  syncDraft,
  formatDraftTime,
} from '../web/src/lib/core/po-draft.js'

function memStorage(opts = {}) {
  const m = new Map()
  return {
    m,
    getItem(k) {
      if (opts.throwGet) throw new Error('denied')
      return m.has(k) ? m.get(k) : null
    },
    setItem(k, v) {
      if (opts.throwSet) throw new Error('QuotaExceededError')
      m.set(k, String(v))
    },
    removeItem(k) {
      if (opts.throwRemove) throw new Error('denied')
      m.delete(k)
    },
  }
}

const ITEM = { id: 'i1', code: '1000/A', description: 'BOLT M8', uom: 'PCS', cost: 1.5, selling_price: 2 }
const SNAP = {
  supplier: { id: 's1', code: '4000/A01', name: 'AMFIX TRADING' },
  notes: '本月补货',
  lines: [
    { lineId: null, item: ITEM, itemQuery: '1000/A', qty: '10', unitPrice: '1.5' },
    { lineId: null, item: null, itemQuery: '10', qty: '', unitPrice: '' },
  ],
}
const BLANK = { supplier: null, notes: '', lines: [{ lineId: null, item: null, itemQuery: '', qty: '', unitPrice: '' }] }

test('draftKey：按用户 + 新建/已有 PO 区分，用户串不进别人的键', () => {
  const a = draftKey('user-a', undefined)
  const b = draftKey('user-b', undefined)
  const c = draftKey('user-a', 'po-uuid-1')
  const d = draftKey('user-a', 'po-uuid-2')
  assert.equal(new Set([a, b, c, d]).size, 4)
  assert.match(a, /^tj_po_draft:v1:user-a:new$/)
  assert.match(c, /^tj_po_draft:v1:user-a:po:po-uuid-1$/)
  // 用户名含冒号也不会拼成别人的键
  assert.notEqual(draftKey('x:new', undefined), draftKey('x', 'new'))
  assert.match(draftKey('', undefined), /:anon:new$/)
})

test('serialize → parse 往返：内容与时间保留，行 key 不入草稿', () => {
  const text = serializeDraft(SNAP, { now: 1700000000000, base: '2026-12-01T00:00:00Z' })
  const d = parseDraft(text)
  assert.equal(d.savedAt, 1700000000000)
  assert.equal(d.base, '2026-12-01T00:00:00Z')
  assert.deepEqual(d.snapshot, SNAP)
  assert.equal(JSON.parse(text).v, DRAFT_VERSION)
})

test('normalizeSnapshot：多余字段（如 React key）被丢弃，数字类 qty 判非法', () => {
  const s = normalizeSnapshot({
    ...SNAP,
    junk: 1,
    lines: [{ ...SNAP.lines[0], key: 'k123', extra: true }],
  })
  assert.equal(s.lines[0].key, undefined)
  assert.equal(normalizeSnapshot({ ...SNAP, lines: [{ ...SNAP.lines[0], qty: 10 }] }), null)
  assert.equal(normalizeSnapshot({ ...SNAP, notes: 5 }), null)
  assert.equal(normalizeSnapshot({ ...SNAP, supplier: { code: 1, name: 'x' } }), null)
  assert.equal(normalizeSnapshot({ ...SNAP, lines: 'no' }), null)
  assert.equal(normalizeSnapshot({ ...SNAP, lines: [{ ...SNAP.lines[0], item: { code: 'x' } }] }), null)
  assert.equal(normalizeSnapshot(null), null)
  assert.equal(normalizeSnapshot([]), null)
})

test('parseDraft：坏 JSON / 版本不符 / 结构不符 / 无时间 一律 null 且不抛错', () => {
  assert.equal(parseDraft(null), null)
  assert.equal(parseDraft(''), null)
  assert.equal(parseDraft('{not json'), null)
  assert.equal(parseDraft('123'), null)
  assert.equal(parseDraft(JSON.stringify({ v: 2, savedAt: 1, snapshot: SNAP })), null)
  assert.equal(parseDraft(JSON.stringify({ v: 1, snapshot: SNAP })), null)
  assert.equal(parseDraft(JSON.stringify({ v: 1, savedAt: 1, snapshot: { lines: 3 } })), null)
  assert.equal(parseDraft(JSON.stringify({ v: 1, savedAt: 'now', snapshot: SNAP })), null)
})

test('snapshotsEqual / isBlankSnapshot', () => {
  assert.equal(snapshotsEqual(SNAP, JSON.parse(JSON.stringify(SNAP))), true)
  assert.equal(snapshotsEqual(SNAP, { ...SNAP, notes: '改了' }), false)
  assert.equal(snapshotsEqual(SNAP, null), false)
  // 末尾多出的空白行不算改动；中间/有内容的行才算
  const blankLine = { lineId: null, item: null, itemQuery: '', qty: '', unitPrice: '' }
  assert.equal(snapshotsEqual(BLANK, { ...BLANK, lines: [blankLine, blankLine, blankLine] }), true)
  assert.equal(snapshotsEqual(BLANK, { ...BLANK, lines: [] }), true)
  assert.equal(snapshotsEqual(SNAP, { ...SNAP, lines: [...SNAP.lines, blankLine] }), true)
  assert.equal(snapshotsEqual(SNAP, { ...SNAP, lines: [blankLine, ...SNAP.lines] }), false)
  // 已保存行（有 lineId）即使被清空也算有内容
  const saved = { ...BLANK, lines: [{ ...blankLine, lineId: 'L1' }] }
  assert.equal(snapshotsEqual(saved, BLANK), false)
  assert.equal(isBlankSnapshot(BLANK), true)
  assert.equal(isBlankSnapshot({ ...BLANK, notes: '  ' }), true)
  assert.equal(isBlankSnapshot({ ...BLANK, notes: 'x' }), false)
  assert.equal(isBlankSnapshot(SNAP), false)
  const typed = { ...BLANK, lines: [{ ...BLANK.lines[0], qty: '3' }] }
  assert.equal(isBlankSnapshot(typed), false)
})

test('save / load / clear 走注入的 storage', () => {
  const st = memStorage()
  const key = draftKey('u1')
  assert.equal(loadDraft(st, key), null)
  const r = saveDraft(st, key, SNAP, { now: 42 })
  assert.deepEqual(r, { ok: true, savedAt: 42 })
  assert.deepEqual(loadDraft(st, key).snapshot, SNAP)
  assert.equal(loadDraft(st, draftKey('u2')), null) // 别的用户看不到
  assert.equal(clearDraft(st, key), true)
  assert.equal(loadDraft(st, key), null)
})

test('storage 不可用 / 写满 / 读抛错：静默降级不抛', () => {
  const key = draftKey('u1')
  assert.deepEqual(saveDraft(null, key, SNAP), { ok: false })
  assert.equal(loadDraft(null, key), null)
  assert.equal(clearDraft(null, key), false)
  assert.deepEqual(saveDraft(memStorage({ throwSet: true }), key, SNAP), { ok: false })
  assert.equal(loadDraft(memStorage({ throwGet: true }), key), null)
  assert.equal(clearDraft(memStorage({ throwRemove: true }), key), false)
  assert.deepEqual(saveDraft(memStorage(), key, { lines: 1 }), { ok: false }) // 非法快照不写
  assert.equal(getLocalStorage({}), null)
  assert.equal(
    getLocalStorage({
      get localStorage() {
        throw new Error('SecurityError')
      },
    }),
    null,
  )
})

test('坏数据在 storage 里：loadDraft 返回 null，不影响后续覆盖写入', () => {
  const st = memStorage()
  const key = draftKey('u1')
  st.setItem(key, '{"v":1,"savedAt":1,"snapshot":')
  assert.equal(loadDraft(st, key), null)
  assert.equal(saveDraft(st, key, SNAP).ok, true)
  assert.notEqual(loadDraft(st, key), null)
})

test('syncDraft：与基线不同就写，改回基线就删；写失败返回 failed 且不丢旧草稿', () => {
  const st = memStorage()
  const key = draftKey('u1')
  assert.deepEqual(syncDraft(st, key, SNAP, BLANK, { now: 7 }), { status: 'saved', savedAt: 7 })
  assert.notEqual(loadDraft(st, key), null)
  assert.deepEqual(syncDraft(st, key, BLANK, BLANK), { status: 'cleared' })
  assert.equal(loadDraft(st, key), null)

  syncDraft(st, key, SNAP, BLANK, { now: 8 })
  const bad = memStorage({ throwSet: true })
  assert.deepEqual(syncDraft(bad, key, SNAP, BLANK), { status: 'failed' })
})

test('PO 保存成功清草稿 / 失败保留草稿（编辑器用 clearDraft 与 syncDraft 的约定）', () => {
  const st = memStorage()
  const key = draftKey('u1')
  syncDraft(st, key, SNAP, BLANK)
  // 保存失败：什么都不做 → 草稿还在
  assert.notEqual(loadDraft(st, key), null)
  // 保存成功：清草稿；随后内容 == 已保存基线，同步也不会再写回来
  clearDraft(st, key)
  assert.equal(syncDraft(st, key, SNAP, SNAP).status, 'cleared')
  assert.equal(loadDraft(st, key), null)
})

test('编辑已有 PO 的草稿互相独立，base 保留', () => {
  const st = memStorage()
  const k1 = draftKey('u1', 'po-1')
  const k2 = draftKey('u1', 'po-2')
  const kNew = draftKey('u1')
  saveDraft(st, k1, SNAP, { base: 'T1' })
  assert.equal(loadDraft(st, k1).base, 'T1')
  assert.equal(loadDraft(st, k2), null)
  assert.equal(loadDraft(st, kNew), null)
})

test('serializeDraft：超大草稿拒写', () => {
  const huge = { ...SNAP, notes: 'x'.repeat(500_000) }
  assert.equal(serializeDraft(huge), null)
})

test('formatDraftTime', () => {
  const d = new Date(2026, 11, 5, 9, 7).getTime()
  assert.equal(formatDraftTime(d), '09:07')
  assert.equal(formatDraftTime(d, true), '05/12 09:07')
  assert.equal(formatDraftTime(NaN), '')
})
