// PO 编辑器草稿（本机浏览器 localStorage）的纯函数核心。
// 草稿只存在本机浏览器里，绝不写后端：后端 po_save 会生成正式 PO 并触发后续流程。
// 全部函数不依赖 DOM/React；storage 由调用方注入（测试里用内存假实现）。
// 约定：读到坏数据 / 版本不符 / 结构不符 → 当作没有草稿（返回 null），从不抛错；
// storage 不可用或写满 → 返回 false，静默降级。

export const DRAFT_VERSION = 1
export const DRAFT_KEY_PREFIX = 'tj_po_draft'
/** 单个草稿序列化后的上限（字符数）：防止异常数据撑爆 localStorage */
export const DRAFT_MAX_CHARS = 400_000
const MAX_LINES = 500

function isObj(x) {
  return x !== null && typeof x === 'object' && !Array.isArray(x)
}

function str(x) {
  return typeof x === 'string' ? x : null
}

/**
 * 草稿键：tj_po_draft:v1:<用户>:new 或 tj_po_draft:v1:<用户>:po:<PO uuid>
 * 用户=Supabase 登录用户 id（共用电脑换人登录不串单）；生产无登录时调用方传 'anon'。
 */
export function draftKey(userKey, poId) {
  const u = encodeURIComponent(String(userKey || 'anon'))
  const scope = poId ? `po:${encodeURIComponent(String(poId))}` : 'new'
  return `${DRAFT_KEY_PREFIX}:v${DRAFT_VERSION}:${u}:${scope}`
}

function normItem(raw) {
  if (raw === null || raw === undefined) return null
  if (!isObj(raw)) return undefined // 非法
  const code = str(raw.code)
  const description = str(raw.description)
  if (code === null || description === null) return undefined
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  return {
    id: str(raw.id) ?? '',
    code,
    description,
    uom: str(raw.uom),
    cost: num(raw.cost),
    selling_price: num(raw.selling_price),
    // 只在是新货时带这个键：旧草稿与普通行的内容保持原样
    ...(raw.isNew === true ? { isNew: true } : {}),
  }
}

/**
 * 把任意输入规整成快照；结构不符返回 null。
 * 快照：{ supplier: {id,code,name}|null, notes: string, lines: [{lineId, item, itemQuery, qty, unitPrice}] }
 */
export function normalizeSnapshot(raw) {
  if (!isObj(raw)) return null
  let supplier = null
  if (raw.supplier !== null && raw.supplier !== undefined) {
    if (!isObj(raw.supplier)) return null
    const code = str(raw.supplier.code)
    const name = str(raw.supplier.name)
    if (code === null || name === null) return null
    supplier = { id: str(raw.supplier.id) ?? '', code, name }
  }
  const notes = raw.notes === undefined || raw.notes === null ? '' : str(raw.notes)
  if (notes === null) return null
  if (!Array.isArray(raw.lines) || raw.lines.length > MAX_LINES) return null
  const lines = []
  for (const l of raw.lines) {
    if (!isObj(l)) return null
    const item = normItem(l.item)
    if (item === undefined) return null
    const itemQuery = str(l.itemQuery ?? '')
    const qty = str(l.qty ?? '')
    const unitPrice = str(l.unitPrice ?? '')
    if (itemQuery === null || qty === null || unitPrice === null) return null
    const lineId = l.lineId === undefined || l.lineId === null ? null : str(l.lineId)
    if (l.lineId !== undefined && l.lineId !== null && lineId === null) return null
    lines.push({ lineId, item, itemQuery, qty, unitPrice })
  }
  return { supplier, notes, lines }
}

function isBlankLine(l) {
  return !l.lineId && !l.item && !l.itemQuery.trim() && !l.qty.trim() && !l.unitPrice.trim()
}

/** 比较用：去掉末尾的空白行（点了「加一行」但没填，不算改动） */
function canonical(s) {
  const lines = [...s.lines]
  while (lines.length > 0 && isBlankLine(lines[lines.length - 1])) lines.pop()
  // 「新货」标签会随机器人建好而消失，不算内容改动
  return { ...s, lines: lines.map((l) => (l.item?.isNew ? { ...l, item: { ...l.item, isNew: undefined } } : l)) }
}

/** 内容比较（忽略行的随机 key 与末尾空白行）：true=两份快照内容一致 */
export function snapshotsEqual(a, b) {
  const na = normalizeSnapshot(a)
  const nb = normalizeSnapshot(b)
  if (!na || !nb) return false
  return JSON.stringify(canonical(na)) === JSON.stringify(canonical(nb))
}

/** 空白快照＝没有任何输入（新建 PO 的初始状态） */
export function isBlankSnapshot(snapshot) {
  const s = normalizeSnapshot(snapshot)
  if (!s) return true
  if (s.supplier || s.notes.trim()) return false
  return s.lines.every(
    (l) => !l.item && !l.itemQuery.trim() && !l.qty.trim() && !l.unitPrice.trim(),
  )
}

/**
 * 序列化草稿。base：编辑已有 PO 时记下载入时的 updated_at，恢复时用来提示「草稿之后单子被改过」。
 * 返回 JSON 字符串；快照结构不符或过大返回 null。
 */
export function serializeDraft(snapshot, { now = Date.now(), base = null } = {}) {
  const s = normalizeSnapshot(snapshot)
  if (!s) return null
  const text = JSON.stringify({
    v: DRAFT_VERSION,
    savedAt: now,
    base: typeof base === 'string' ? base : null,
    snapshot: s,
  })
  return text.length > DRAFT_MAX_CHARS ? null : text
}

/** 解析草稿；失败/版本不符/结构不符一律 null */
export function parseDraft(text) {
  if (typeof text !== 'string' || !text) return null
  let obj
  try {
    obj = JSON.parse(text)
  } catch {
    return null
  }
  if (!isObj(obj) || obj.v !== DRAFT_VERSION) return null
  if (typeof obj.savedAt !== 'number' || !Number.isFinite(obj.savedAt)) return null
  const snapshot = normalizeSnapshot(obj.snapshot)
  if (!snapshot) return null
  return {
    snapshot,
    savedAt: obj.savedAt,
    base: typeof obj.base === 'string' ? obj.base : null,
  }
}

/** 取浏览器 localStorage；隐私模式/被禁用/访问即抛错时返回 null */
export function getLocalStorage(scope = globalThis) {
  try {
    const s = scope.localStorage
    if (!s || typeof s.getItem !== 'function') return null
    return s
  } catch {
    return null
  }
}

/** 读草稿；无/坏/storage 不可用 → null */
export function loadDraft(storage, key) {
  if (!storage) return null
  try {
    return parseDraft(storage.getItem(key))
  } catch {
    return null
  }
}

/** 写草稿；成功返回 {ok:true, savedAt}，失败（满/不可用/快照非法）返回 {ok:false} */
export function saveDraft(storage, key, snapshot, opts = {}) {
  if (!storage) return { ok: false }
  const now = opts.now ?? Date.now()
  const text = serializeDraft(snapshot, { now, base: opts.base ?? null })
  if (text === null) return { ok: false }
  try {
    storage.setItem(key, text)
    return { ok: true, savedAt: now }
  } catch {
    return { ok: false }
  }
}

/** 删草稿；失败也不抛 */
export function clearDraft(storage, key) {
  if (!storage) return false
  try {
    storage.removeItem(key)
    return true
  } catch {
    return false
  }
}

/**
 * 同步一次草稿：与基线（新建=空白，编辑=载入时的单据内容）一致就删草稿，否则写草稿。
 * 返回 'saved' | 'cleared' | 'failed'
 */
export function syncDraft(storage, key, snapshot, baseline, opts = {}) {
  if (snapshotsEqual(snapshot, baseline)) {
    clearDraft(storage, key)
    return { status: 'cleared' }
  }
  const r = saveDraft(storage, key, snapshot, opts)
  return r.ok ? { status: 'saved', savedAt: r.savedAt } : { status: 'failed' }
}

/** 草稿时间展示：withDate=false → HH:MM；true → DD/MM HH:MM（本地时区） */
export function formatDraftTime(ms, withDate = false) {
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return ''
  const p = (n) => String(n).padStart(2, '0')
  const hm = `${p(d.getHours())}:${p(d.getMinutes())}`
  return withDate ? `${p(d.getDate())}/${p(d.getMonth() + 1)} ${hm}` : hm
}
