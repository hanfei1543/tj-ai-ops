import { t } from '@/i18n'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  GripVertical,
  Loader2,
  Lock,
  Merge,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  createPo,
  deletePo,
  getPo,
  IS_PREVIEW_SCHEMA,
  listPos,
  reorderLines,
  requestPush,
  searchItems,
  searchSuppliers,
  updatePo,
} from '@/lib/tjPoApi'
import type { Item, NewItemRequest, PoHeader, PoLineInput, Supplier } from '@/types/tjPo'
import NewItemModal, { NewTag } from '@/components/NewItemModal'
import { cancelledNewItems, itemErrorText, pendingNewItems } from '@/lib/itemRequestApi'
import { parseDecimalString } from '@/lib/core/gr-form.js'
import { isCombinableSource, isReceivablePoStatus } from '@/lib/core/gr-form.js'
import { toPoLineInputs } from '@/lib/core/po-input.js'
import {
  clearDraft,
  draftKey,
  formatDraftTime,
  getLocalStorage,
  isBlankSnapshot,
  loadDraft,
  snapshotsEqual,
  syncDraft,
} from '@/lib/core/po-draft.js'
import type { DraftSnapshot } from '@/lib/core/po-draft.js'
import { supabase } from '@/lib/supabaseClient'

// ---------------------------------------------------------------------------
// 工具
// ---------------------------------------------------------------------------

let uid = 0
function nextKey(): string {
  uid += 1
  return `k${Date.now()}_${uid}`
}

function fmtDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const yyyy = d.getFullYear()
  const hh = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}`
}

/** PO 状态徽章：区分普通单 / 合并单 / 合并占用 / 已合并 */
function poStatusBadge(status: string, poType: string): { label: string; cls: string } {
  if (poType === 'combined') {
    if (status === 'pending_approval') return { label: t('po.badge.merged_pending'), cls: 'bg-amber-100 text-amber-700' }
    if (status === 'exported') return { label: t('po.badge.merged_exported'), cls: 'bg-emerald-100 text-emerald-700' }
    if (status === 'pending_push') return { label: t('po.badge.merged_pushing'), cls: 'bg-blue-100 text-blue-700' }
    return { label: t('po.badge.merged'), cls: 'bg-violet-100 text-violet-700' }
  }
  switch (status) {
    case 'exported':
      return { label: t('po.badge.exported'), cls: 'bg-emerald-100 text-emerald-700' }
    case 'pending_push':
      return { label: t('po.badge.pushing'), cls: 'bg-blue-100 text-blue-700' }
    case 'combining':
      return { label: t('po.badge.combining'), cls: 'bg-blue-100 text-blue-700' }
    case 'combined':
      return { label: t('po.badge.combined'), cls: 'bg-slate-200 text-slate-600' }
    case 'pending_approval':
      return { label: t('po.badge.pending_approval'), cls: 'bg-amber-100 text-amber-700' }
    default:
      return { label: t('po.badge.not_exported'), cls: 'bg-amber-100 text-amber-700' }
  }
}

interface EditableLine {
  key: string
  lineId?: string // 已保存行的 uuid id（拖曳排序持久化用）
  item: Item | null
  itemQuery: string
  qty: string
  unitPrice: string
}

function emptyLine(): EditableLine {
  return { key: nextKey(), item: null, itemQuery: '', qty: '', unitPrice: '' }
}

/** 编辑器当前内容 → 草稿快照（行的随机 key 不入草稿） */
function toDraftSnapshot(supplier: Supplier | null, lines: EditableLine[], notes: string): DraftSnapshot {
  return {
    supplier: supplier ? { id: supplier.id, code: supplier.code, name: supplier.name } : null,
    notes,
    lines: lines.map((l) => ({
      lineId: l.lineId ?? null,
      item: l.item,
      itemQuery: l.itemQuery,
      qty: l.qty,
      unitPrice: l.unitPrice,
    })),
  }
}

const BLANK_DRAFT: DraftSnapshot = { supplier: null, notes: '', lines: [] }

/** 自动保存草稿的防抖（毫秒） */
const DRAFT_DEBOUNCE_MS = 800

/** 订货方（朋友五金店）署名 */
const ORDER_FROM = 'THIONG JOO HARDWARE & MACHINERY SDN BHD'

/** 开单人员名单（保存时选择记录谁开的单） */
const CREATED_BY_OPTIONS = ['Ms Toh', 'Ngam Cheng Jye', 'Keh Lee', 'Ms Teow', 'Ah Huat']

/** 把 PO 内容格式化成可复制的订货单（给供应商）：只写商品名 + 数量 + 单位，不写编号和单价 */
function buildCopyText(lines: EditableLine[]): string {
  const parts: string[] = [`Order (${ORDER_FROM})`, '']
  lines.forEach((l, i) => {
    if (!l.item) return
    const qty = parseFloat(l.qty) || 0
    const uom = l.item.uom ? ` ${l.item.uom}` : ''
    parts.push(`${i + 1}. ${l.item.description} - ${qty}${uom}`)
  })
  return parts.join('\n')
}

/** 复制到剪贴板（带 fallback） */
async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(ta)
      return ok
    } catch {
      return false
    }
  }
}

// ---------------------------------------------------------------------------
// 供应商选择器
// ---------------------------------------------------------------------------

function SupplierPicker({
  value,
  onPicked,
  autoFocus,
}: {
  value: Supplier | null
  onPicked: (s: Supplier) => void
  autoFocus?: boolean
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Supplier[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus()
  }, [autoFocus])

  useEffect(() => {
    const q = query.trim()
    if (!q) {
      setResults([])
      setOpen(false)
      return
    }
    if (value && q === value.name) return
    setLoading(true)
    const t = setTimeout(async () => {
      try {
        const r = await searchSuppliers(q)
        setResults(r)
        setOpen(r.length > 0)
        setHighlight(0)
      } catch {
        /* 忽略搜索错误 */
      }
      setLoading(false)
    }, 250)
    return () => clearTimeout(t)
  }, [query, value])

  function pick(s: Supplier) {
    onPicked(s)
    setQuery('')
    setResults([])
    setOpen(false)
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!open || results.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlight((h) => Math.min(h + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlight((h) => Math.max(h - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      pick(results[highlight])
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  // 已选中：显示名字 + 清除按钮
  if (value) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-slate-800">{value.name}</div>
          <div className="text-xs text-slate-500">{value.code}</div>
        </div>
        <button
          type="button"
          onClick={() => {
            onPicked(null as unknown as Supplier)
            inputRef.current?.focus()
          }}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-emerald-100 hover:text-slate-600"
          aria-label={t('po.supplier.aria_change')}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    )
  }

  return (
    <div className="relative">
      <div className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-100">
        <Search className="h-4 w-4 shrink-0 text-slate-400" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          onFocus={() => results.length > 0 && setOpen(true)}
          placeholder={t('po.supplier.placeholder')}
          className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
        />
        {loading && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
      </div>
      {open && (
        <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-slate-200 bg-white shadow-lg">
          {results.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault()
                  pick(s)
                }}
                onMouseEnter={() => setHighlight(i)}
                className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left ${
                  i === highlight ? 'bg-emerald-50' : ''
                }`}
              >
                <span className="truncate text-sm text-slate-800">{s.name}</span>
                <span className="shrink-0 text-xs text-slate-400">{s.code}</span>
              </button>
            </li>
          ))}
          {results.length === 0 && !loading && (
            <li className="px-4 py-3 text-sm text-slate-400">{t('po.supplier.empty')}</li>
          )}
        </ul>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// 主页面
// ---------------------------------------------------------------------------

export default function TjPoSystemPage() {
  const { poId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()

  const isNew = location.pathname.endsWith('/new')

  if (poId || isNew) {
    return (
      <PoEditor
        key={isNew ? 'new' : poId}
        poId={isNew ? undefined : poId}
        onBack={() => navigate(-1)}
        onSaved={() => navigate(-1)}
      />
    )
  }
  return (
    <PoList
      onCreate={() => navigate('/tj-po-system/new')}
      onEdit={(id) => navigate(`/tj-po-system/${id}`)}
      onCombine={(ids) => navigate(`/tj-po-system/combine?ids=${ids.join(',')}`)}
    />
  )
}

// ---------------------------------------------------------------------------
// PO 列表
// ---------------------------------------------------------------------------

function PoList({
  onCreate,
  onEdit,
  onCombine,
}: {
  onCreate: () => void
  onEdit: (id: string) => void
  onCombine: (ids: string[]) => void
}) {
  const navigate = useNavigate()
  const [pos, setPos] = useState<PoHeader[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [exportingId, setExportingId] = useState('')
  const [combineMode, setCombineMode] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [search, setSearch] = useState('')
  const [loggedOut, setLoggedOut] = useState(false)

  // 合并模式下勾了第一张后：列表只显示同一 Supplier Code、可合并的单，免得逐张翻找。
  const selectedSupplierCode = combineMode
    ? (pos.find((x) => selected.has(x.id))?.supplier_code ?? null)
    : null
  const searchQ = search.trim().toLowerCase()
  const visiblePos = pos.filter((p) => {
    if (selectedSupplierCode !== null) {
      return selected.has(p.id) || (p.supplier_code === selectedSupplierCode && isCombinableSource(p))
    }
    if (!searchQ) return true
    return (
      (p.supplier_name ?? '').toLowerCase().includes(searchQ) ||
      (p.supplier_code ?? '').toLowerCase().includes(searchQ) ||
      (p.po_id ?? '').toLowerCase().includes(searchQ)
    )
  })

  // 合并单来源单集合（按 source_po_ids 关系，不依赖 status）：来源单不显示推送按钮。
  const combinedSourcePoNumbers = new Set(
    pos.flatMap((p) => (p.po_type === 'combined' ? (p.source_po_ids ?? []) : []))
  )

  useEffect(() => {
    let mounted = true
    const load = () => {
      listPos()
        .then((r) => mounted && setPos(r))
        .catch((e) => mounted && setError(e.message))
        .finally(() => mounted && setLoading(false))
    }
    load()
    // 每 5 秒轮询刷新：VPS 推送完成后「推送中…」自动变「已导出」，无需手动刷新
    const timer = setInterval(load, 5000)
    return () => {
      mounted = false
      clearInterval(timer)
    }
  }, [])

  async function handleExportPo(p: PoHeader) {
    setExportingId(p.id)
    setError('')
    try {
      await requestPush(p.id)
      const r = await listPos()
      setPos(r)
    } catch (e: any) {
      setError(e.message || t('po.list.err.push_failed'))
    } finally {
      setExportingId('')
    }
  }

  // 合并勾选：只允许 standard + confirmed + frozen=false（后端同样拒绝）；强制相同 Supplier Code
  function toggleSelect(p: PoHeader) {
    if (!isCombinableSource(p)) {
      setError(
        t('po.list.err.not_combinable', { po_id: p.po_id, po_type: p.po_type, status: p.status + (p.frozen ? t('po.badge.frozen_suffix') : '') }),
      )
      return
    }
    if (selected.has(p.id)) {
      const next = new Set(selected)
      next.delete(p.id)
      setSelected(next)
      return
    }
    const already = pos.find((x) => selected.has(x.id))
    if (already && already.supplier_code !== p.supplier_code) {
      setError(t('po.list.err.supplier_mismatch'))
      return
    }
    const next = new Set(selected)
    next.add(p.id)
    setSelected(next)
    setError('')
  }

  // 没登录才提示登录
  useEffect(() => {
    if (!IS_PREVIEW_SCHEMA) return
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setLoggedOut(!session))
    return () => data.subscription.unsubscribe()
  }, [])

  function handleCombine() {
    if (selected.size < 2) {
      setError(t('po.list.err.select_two'))
      return
    }
    onCombine(Array.from(selected))
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 md:px-8">
      <div className="mx-auto max-w-3xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold leading-tight text-slate-900">{t('po.noun')}</h1>
            <p className="text-sm font-medium text-slate-500">Purchase Order</p>
            <p className="mt-1 text-sm text-slate-500">{t('po.list.desc')}</p>
            {loggedOut && (
              <p className="mt-1 text-xs text-amber-600">
                {t('po.list.preview_hint')}
                <button
                  type="button"
                  onClick={() => navigate('/tj-po-system/receipts')}
                  className="ml-1 font-semibold underline"
                >
                  {t('po.list.receipt_login')}
                </button>
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {IS_PREVIEW_SCHEMA && (
              <button
                type="button"
                onClick={() => navigate('/tj-po-system/items')}
                className="inline-flex items-center whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t('newitem.list.title')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setCombineMode((v) => !v)
                setSelected(new Set())
                setError('')
              }}
              className={`inline-flex items-center gap-2 whitespace-nowrap rounded-xl border px-3 py-2.5 text-sm font-semibold ${
                combineMode
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Merge className="h-4 w-4" /> {t('combine.title')}
            </button>
            <button
              type="button"
              onClick={onCreate}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" /> {t('po.list.btn.new')}
            </button>
          </div>
        </header>

        {combineMode && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
            <span className="text-sm text-emerald-800">{t('po.list.combine_mode_hint')}</span>
            <button
              type="button"
              onClick={handleCombine}
              disabled={selected.size < 2}
              className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {t('po.list.btn.combine_count', { count: selected.size })}
            </button>
          </div>
        )}

        {selectedSupplierCode !== null ? (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-sm text-emerald-800">
            {t('po.list.same_supplier_hint', { supplier_code: selectedSupplierCode })}
          </div>
        ) : (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 focus-within:border-emerald-400">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('po.list.search_placeholder')}
              aria-label={t('po.list.search_placeholder')}
              className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label={t('po.list.search_clear')}
                className="shrink-0 rounded p-0.5 text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20 text-slate-400">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> {t('common.loading')}
          </div>
        ) : pos.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center">
            <p className="text-slate-500">{t('po.list.empty')}</p>
            <button
              type="button"
              onClick={onCreate}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" /> {t('po.list.btn.create_first')}
            </button>
          </div>
        ) : visiblePos.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center text-sm text-slate-500">
            {t('po.list.search_empty')}
          </div>
        ) : (
          <ul className="space-y-2">
            {visiblePos.map((p) => {
              const s = poStatusBadge(p.status, p.po_type)
              const combinable = isCombinableSource(p)
              const notCombinable = combineMode && !combinable
              const receivable = isReceivablePoStatus(p.status)
              return (
                <li
                  key={p.id}
                  className={`flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-4 transition-colors hover:border-emerald-300 ${
                    notCombinable ? 'opacity-50' : ''
                  }`}
                >
                  {combineMode && (
                    <input
                      type="checkbox"
                      checked={selected.has(p.id)}
                      onChange={() => toggleSelect(p)}
                      disabled={!combinable}
                      className="h-4 w-4 shrink-0 accent-emerald-600 disabled:opacity-30"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      combineMode
                        ? toggleSelect(p)
                        : p.po_type === 'combined'
                          ? navigate(`/tj-po-system/combine?id=${p.id}`)
                          : onEdit(p.id)
                    }
                    disabled={notCombinable}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-slate-900">{p.po_id}</span>
                      {p.created_by && (
                        <span className="rounded-md bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-700">[{p.created_by}]</span>
                      )}
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.cls}`}>{s.label}</span>
                    </div>
                    <div className="mt-1 truncate text-sm text-slate-700">{p.supplier_name}</div>
                    <div className="mt-0.5 text-xs text-slate-400">
                      {t('po.list.line_summary', { supplier_code: p.supplier_code, line_count: p.line_count ?? 0, created_at: fmtDate(p.created_at) })}
                      {p.source_po_ids && p.source_po_ids.length > 0 && (
                        <span className="ml-1 text-slate-300">{t('po.list.source_from', { po_ids: p.source_po_ids.join(', ') })}</span>
                      )}
                    </div>
                  </button>
                  {!combineMode && p.po_type === 'combined' && p.status === 'confirmed' && (
                    <span
                      className="shrink-0 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-500"
                      title={t('po.list.frozen_title')}
                    >
                      {t('po.list.frozen_badge')}
                    </span>
                  )}
                  {!combineMode && receivable && (
                    <button
                      type="button"
                      onClick={() => navigate(`/tj-po-system/receipts/new?po_ids=${p.id}`)}
                      disabled={!IS_PREVIEW_SCHEMA}
                      title={
                        IS_PREVIEW_SCHEMA
                          ? t('po.list.register_title_preview')
                          : t('po.list.register_title_prod')
                      }
                      className="shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {/* 登记本次收货：仅在预览环境启用。 */}
                    {t('po.list.btn.register_receipt')}
                    </button>
                  )}
                  {!combineMode && p.status === 'confirmed' && p.po_type !== 'combined' && !combinedSourcePoNumbers.has(p.po_id) && !IS_PREVIEW_SCHEMA && (
                    <button
                      type="button"
                      onClick={() => handleExportPo(p)}
                      disabled={exportingId === p.id}
                      className="flex shrink-0 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                    >
                      {exportingId === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                      {/* 发送采购 PO 到电脑：保持现有推送流程。 */}
                          {t('po.list.btn.push')}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// PO 编辑器
// ---------------------------------------------------------------------------

function PoEditor({
  poId,
  onBack,
  onSaved,
}: {
  poId?: string
  onBack: () => void
  onSaved: () => void
}) {
  const navigate = useNavigate()
  const [supplier, setSupplier] = useState<Supplier | null>(null)
  const [lines, setLines] = useState<EditableLine[]>([emptyLine()])
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(!!poId)
  const [saving, setSaving] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const [savedPoId, setSavedPoId] = useState<string | undefined>(poId)
  const [createdBy, setCreatedBy] = useState<string | null>(null)
  const [showPersonPicker, setShowPersonPicker] = useState(false)
  const [frozen, setFrozen] = useState(false)
  const [poStatus, setPoStatus] = useState('')
  const [poType, setPoType] = useState('standard')
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)
  // po_save 幂等键：同一编辑会话重试不会重复建单
  const poRequestId = useRef<string>(crypto.randomUUID())

  // ---- 本机草稿（localStorage，绝不写后端）----
  // 用户键：预览环境=登录用户 id（共用电脑换人不串单）；生产无登录=anon。null=还在读登录态
  const [userKey, setUserKey] = useState<string | null>(IS_PREVIEW_SCHEMA ? null : 'anon')
  const [draftReady, setDraftReady] = useState(false)
  const [restoredAt, setRestoredAt] = useState<number | null>(null)
  const [restoredStale, setRestoredStale] = useState(false)
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null)
  const storageRef = useRef(getLocalStorage())
  // 基线：新建=空白；编辑=载入时的单据内容。与基线不同才算「有未保存内容」
  const baselineRef = useRef<DraftSnapshot>(BLANK_DRAFT)
  const baseUpdatedRef = useRef<string | null>(null)
  const draftKeyRef = useRef('')
  const draftReadyRef = useRef(false)
  const latestSnapshotRef = useRef<DraftSnapshot>(BLANK_DRAFT)
  const lockedRef = useRef(false)

  const lineRefs = useRef<Record<string, { item: HTMLInputElement | null; qty: HTMLInputElement | null; price: HTMLInputElement | null }>>({})

  // 始终指向最新 lines，供拖曳排序读取（避免闭包陈旧）
  const linesRef = useRef(lines)
  useEffect(() => {
    linesRef.current = lines
  }, [lines])

  // 只有「恢复出来的内容已经渲染」之后才允许落盘：否则 StrictMode 的模拟卸载 / 极早的卸载
  // 会拿着还没更新的空白快照把刚读到的草稿当成「回到基线」删掉
  useEffect(() => {
    draftReadyRef.current = draftReady
  }, [draftReady])

  // 读登录用户（草稿按用户分键）
  useEffect(() => {
    if (!IS_PREVIEW_SCHEMA) return
    let alive = true
    supabase.auth
      .getSession()
      .then(({ data }) => alive && setUserKey(data.session?.user?.id ?? 'anon'))
      .catch(() => alive && setUserKey('anon'))
    return () => {
      alive = false
    }
  }, [])

  function applySnapshot(snap: DraftSnapshot) {
    setSupplier(snap.supplier)
    setNotes(snap.notes)
    setLines(
      snap.lines.length > 0
        ? snap.lines.map((l) => ({
            key: nextKey(),
            lineId: l.lineId ?? undefined,
            item: l.item,
            itemQuery: l.itemQuery,
            qty: l.qty,
            unitPrice: l.unitPrice,
          }))
        : [emptyLine()],
    )
  }

  // 新建 PO：登录态就绪后恢复上次未提交的草稿
  useEffect(() => {
    if (poId || userKey === null) return
    const key = draftKey(userKey, undefined)
    draftKeyRef.current = key
    baselineRef.current = BLANK_DRAFT
    baseUpdatedRef.current = null
    const d = loadDraft(storageRef.current, key)
    // 草稿读取期间用户已经开始输入的话，不覆盖用户的输入
    if (d && !isBlankSnapshot(d.snapshot) && isBlankSnapshot(latestSnapshotRef.current)) {
      applySnapshot(d.snapshot)
      setRestoredAt(d.savedAt)
      setDraftSavedAt(d.savedAt)
    }
    setDraftReady(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poId, userKey])

  // 加载已有 PO（载入后再恢复该 PO 自己的草稿）
  useEffect(() => {
    if (!poId || userKey === null) return
    let alive = true
    getPo(poId)
      .then(async (po) => {
        // 还没建进 IRS 的行打「新货」标签；查不到不影响开单
        const pending = IS_PREVIEW_SCHEMA
          ? await pendingNewItems(po.lines.map((l) => l.item_code)).catch(() => [])
          : []
        const newCodes = new Set(pending.map((i) => i.code))
        if (!alive) return
        const loadedLines: EditableLine[] = po.lines.map((l) => ({
          key: nextKey(),
          lineId: l.id,
          item: { id: '', code: l.item_code, description: l.description, uom: l.uom, cost: l.unit_price, selling_price: null, ...(newCodes.has(l.item_code) ? { isNew: true } : {}) },
          itemQuery: l.item_code,
          qty: String(l.qty),
          unitPrice: String(l.unit_price),
        }))
        const loadedSupplier: Supplier = { id: '', code: po.supplier_code, name: po.supplier_name }
        setSupplier(loadedSupplier)
        setNotes(po.notes ?? '')
        setLines(loadedLines)
        setCreatedBy(po.created_by ?? null)
        setFrozen(!!po.frozen)
        setPoStatus(po.status)
        setPoType(po.po_type || 'standard')

        const key = draftKey(userKey, poId)
        draftKeyRef.current = key
        baselineRef.current = toDraftSnapshot(loadedSupplier, loadedLines, po.notes ?? '')
        baseUpdatedRef.current = po.updated_at ?? null
        const isLocked = po.po_type === 'combined' && !!po.frozen
        if (!isLocked) {
          const d = loadDraft(storageRef.current, key)
          if (d && !snapshotsEqual(d.snapshot, baselineRef.current)) {
            applySnapshot(d.snapshot)
            setRestoredAt(d.savedAt)
            setDraftSavedAt(d.savedAt)
            // 草稿保存之后这张单又被改过：提醒店员核对（保存会覆盖新内容）
            setRestoredStale(!!d.base && d.base !== (po.updated_at ?? null))
          } else if (d) {
            clearDraft(storageRef.current, key)
          }
        }
        setDraftReady(true)
      })
      .catch((e) => alive && setError(e.message))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poId, userKey])

  const focusItem = useCallback((key: string) => {
    // 等下一帧，确保新行已渲染
    requestAnimationFrame(() => lineRefs.current[key]?.item?.focus())
  }, [])

  const focusQty = useCallback((key: string) => {
    requestAnimationFrame(() => lineRefs.current[key]?.qty?.focus())
  }, [])

  const focusPrice = useCallback((key: string) => {
    requestAnimationFrame(() => lineRefs.current[key]?.price?.focus())
  }, [])

  function updateLine(key: string, patch: Partial<EditableLine>) {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  }

  function addLine() {
    const nl = emptyLine()
    setLines((ls) => [...ls, nl])
    focusItem(nl.key)
  }

  function removeLine(key: string) {
    setLines((ls) => (ls.length > 1 ? ls.filter((l) => l.key !== key) : ls))
  }

  // 拖曳/上移下移排序：更新本地顺序，已保存的 PO 立即持久化 line_no
  function moveLine(from: number, to: number) {
    const ls = linesRef.current
    if (from < 0 || to < 0 || from >= ls.length || to >= ls.length || from === to) return
    const next = [...ls]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    setLines(next)
    // Preview：旧表直写（update line_no）已撤销；顺序在保存时随 po_save 一起落库
    if (savedPoId && next.every((l) => l.lineId) && !IS_PREVIEW_SCHEMA) {
      reorderLines(savedPoId, next.map((l) => l.lineId!)).catch((e) =>
        setError(e.message || t('po.err.sort_save'))
      )
    }
  }

  function handleDragStart(index: number) {
    if (frozen) return
    setDragIndex(index)
  }

  function handleDragOver(index: number) {
    if (dragIndex === null || frozen) return
    if (index !== dropIndex) setDropIndex(index)
  }

  function handleDrop(index: number) {
    if (dragIndex === null || frozen) return
    moveLine(dragIndex, index)
    setDragIndex(null)
    setDropIndex(null)
  }

  function handleDragEnd() {
    setDragIndex(null)
    setDropIndex(null)
  }

  // 商品行内选中商品
  function pickItem(key: string, item: Item) {
    updateLine(key, {
      item,
      itemQuery: item.code,
      unitPrice: item.cost != null ? String(item.cost) : '',
    })
    focusQty(key)
  }

  // 新增货品弹窗：记住是哪一行打开的
  const [newItemFor, setNewItemFor] = useState<{ key: string; name: string } | null>(null)

  function openNewItem(key: string, name: string) {
    if (!supplier) {
      setError(t('newitem.err.need_supplier'))
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    setError('')
    setNewItemFor({ key, name })
  }

  function addNewItemToLine(item: Item, unitPrice: string) {
    const key = newItemFor?.key
    if (!key) return
    setNewItemFor(null)
    setLines((ls) => {
      const patch = { item, itemQuery: item.code, unitPrice }
      return ls.some((l) => l.key === key && !l.item)
        ? ls.map((l) => (l.key === key ? { ...l, ...patch } : l))
        : [...ls, { ...emptyLine(), ...patch }]
    })
    focusQty(key)
  }

  function onNewItemCreated(r: NewItemRequest) {
    addNewItemToLine(
      { id: r.id, code: r.item_code, description: r.description, uom: r.uom, cost: Number(r.cost), selling_price: Number(r.sp1), isNew: true },
      r.cost,
    )
  }

  function buildLines(): PoLineInput[] | null {
    if (!supplier) {
      setError(t('po.err.need_supplier'))
      return null
    }
    const valid = lines.filter((l) => l.item)
    if (valid.length === 0) {
      setError(t('po.err.need_item'))
      return null
    }
    // 先按当前语言提示（toPoLineInputs 的报错只有中文）
    const badRow = lines.findIndex(
      (l) => l.item && !(parseDecimalString(l.qty, { allowZero: false }).ok && parseDecimalString(l.unitPrice).ok),
    )
    if (badRow >= 0) {
      setError(t('po.err.bad_line', { n: badRow + 1 }))
      return null
    }
    try {
      // Preview：decimal string 原样进 po_save（不 parseFloat，避免保存前丢精度）
      return toPoLineInputs(
        valid.map((l) => ({
          id: l.lineId,
          item_code: l.item!.code,
          description: l.item!.description,
          uom: l.item!.uom,
          qty: l.qty,
          unit_price: l.unitPrice,
        })),
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : t('po.err.invalid_lines'))
      return null
    }
  }

  const locked = poType === 'combined' && frozen
  lockedRef.current = locked

  // ---- 草稿自动保存 / 离开前提示 ----
  const snapshot = useMemo(() => toDraftSnapshot(supplier, lines, notes), [supplier, lines, notes])
  latestSnapshotRef.current = snapshot
  // 有未保存内容 = 草稿机制已就绪、单据未锁定、且内容与基线（新建=空白 / 编辑=载入时内容）不同
  const isDirtyRef = useRef(false)
  isDirtyRef.current = draftReady && !locked && !snapshotsEqual(snapshot, baselineRef.current)

  /** 立即把当前内容同步到本机草稿（与基线相同则删草稿）；存储不可用时静默跳过 */
  const flushDraft = useCallback(() => {
    if (!draftReadyRef.current || lockedRef.current || !draftKeyRef.current) return
    const r = syncDraft(storageRef.current, draftKeyRef.current, latestSnapshotRef.current, baselineRef.current, {
      base: baseUpdatedRef.current,
    })
    setDraftSavedAt(r.status === 'saved' ? r.savedAt : null)
  }, [])

  // 输入变化后短延迟写草稿
  useEffect(() => {
    if (!draftReady) return
    const timer = setTimeout(flushDraft, DRAFT_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [snapshot, draftReady, flushDraft])

  // 刷新/关标签/切后台/离开编辑器：立刻落盘；有未保存内容时让浏览器弹默认确认框
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      flushDraft()
      if (isDirtyRef.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushDraft()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    window.addEventListener('pagehide', flushDraft)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      window.removeEventListener('pagehide', flushDraft)
      document.removeEventListener('visibilitychange', onVisibility)
      flushDraft() // 关闭/取消编辑器：草稿保留（防误关）
    }
  }, [flushDraft])

  /** 丢弃草稿：删本机草稿，内容回到基线（新建=空白，编辑=单据当前已保存内容） */
  function handleDiscardDraft() {
    if (!window.confirm(t('po.draft.discard_confirm'))) return
    clearDraft(storageRef.current, draftKeyRef.current)
    applySnapshot(baselineRef.current)
    setRestoredAt(null)
    setRestoredStale(false)
    setDraftSavedAt(null)
  }

  async function doSave(by?: string): Promise<PoHeader | null> {
    if (locked) {
      setError(t('po.err.locked_save'))
      return null
    }
    const parsed = buildLines()
    if (!parsed) return null
    const savedSnapshot = latestSnapshotRef.current
    // 仅在 po_save 成功后清草稿；失败（抛错）时草稿原样保留
    const onSaveSucceeded = (po: PoHeader) => {
      baselineRef.current = savedSnapshot
      baseUpdatedRef.current = po.updated_at ?? null
      clearDraft(storageRef.current, draftKeyRef.current)
      setRestoredAt(null)
      setRestoredStale(false)
      setDraftSavedAt(null)
    }
    setSaving(true)
    setError('')
    try {
      if (IS_PREVIEW_SCHEMA) {
        const gone = await cancelledNewItems(lines.flatMap((l) => (l.item?.isNew ? [l.item] : []))).catch((e) => {
          throw new Error(itemErrorText(e))
        })
        if (gone.length) {
          setError(t('po.err.new_item_cancelled', { codes: gone.join(', ') }))
          return null
        }
      }
      if (savedPoId) {
        const po = await updatePo(savedPoId, supplier!, parsed, notes, poRequestId.current, createdBy)
        setSavedPoId(po.id)
        setPoStatus(po.status)
        setFrozen(!!po.frozen)
        onSaveSucceeded(po)
        return po
      }
      const po = await createPo(supplier!, parsed, by ?? createdBy ?? '', notes, poRequestId.current)
      setSavedPoId(po.id)
      setPoStatus(po.status)
      onSaveSucceeded(po)
      return po
    } catch (e: any) {
      setError(e.message || t('po.err.save_failed'))
      return null
    } finally {
      setSaving(false)
    }
  }

  async function handleSave() {
    // 新建单：先选开单人
    if (!savedPoId && !createdBy) {
      setShowPersonPicker(true)
      return
    }
    const po = await doSave()
    if (po) onSaved()
  }

  function pickPerson(name: string) {
    setCreatedBy(name)
    setShowPersonPicker(false)
    doSave(name).then((po) => {
      if (po) onSaved()
    })
  }

  async function handleCopy() {
    if (!supplier) {
      setError(t('po.err.need_supplier'))
      return
    }
    const text = buildCopyText(lines)
    const ok = await copyToClipboard(text)
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } else {
      setError(t('po.err.copy_failed'))
    }
  }

  async function handleDelete() {
    if (!savedPoId) return
    if (!window.confirm(t('po.confirm.delete'))) return
    try {
      await deletePo(savedPoId)
      // 单已删除：草稿没意义了，且别让离开时的 flush 把它写回去
      baselineRef.current = latestSnapshotRef.current
      clearDraft(storageRef.current, draftKeyRef.current)
      onSaved()
    } catch (e: any) {
      setError(e.message || t('po.err.delete_failed'))
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> {t('common.loading')}
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 md:px-8">
      <div className="mx-auto max-w-4xl">
        {/* 顶部栏 */}
        <div className="mb-6 flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="h-4 w-4" /> {t('common.back')}
          </button>
          <h1 className="whitespace-nowrap text-lg font-bold text-slate-900">
            {savedPoId ? t('po.editor.title_edit', { po_id: savedPoId }) : t('po.list.btn.new')}
          </h1>
          <div className="w-16" />
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        )}

        {restoredAt !== null && !locked && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">
            <span>
              {t('po.draft.restored', { time: formatDraftTime(restoredAt, true) })}
              {restoredStale && <span className="ml-2 font-medium text-amber-700">{t('po.draft.stale')}</span>}
            </span>
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="rounded-lg border border-sky-300 bg-white px-3 py-1 text-xs font-semibold text-sky-800 hover:bg-sky-100"
            >
              {t('po.draft.discard')}
            </button>
          </div>
        )}

        {locked && (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            {t('po.editor.locked_notice')}
            <button
              type="button"
              onClick={() => navigate(`/tj-po-system/combine?id=${savedPoId}`)}
              className="ml-2 font-semibold underline"
            >
              {t('po.editor.locked_link')}
            </button>
          </div>
        )}

        {savedPoId && poStatus === 'confirmed' && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
            <span className="text-sm text-emerald-800">{t('po.editor.confirmed_notice')}</span>
            <button
              type="button"
              onClick={() => navigate(`/tj-po-system/receipts/new?po_ids=${savedPoId}`)}
              disabled={!IS_PREVIEW_SCHEMA}
              title={IS_PREVIEW_SCHEMA ? '' : t('po.editor.confirmed_title_prod')}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {/* 登记本次收货：仅在预览环境启用。 */}
                    {t('po.list.btn.register_receipt')}
            </button>
          </div>
        )}

        {/* 供应商 */}
        <section className="mb-5">
          <label className="mb-1.5 block text-sm font-medium text-slate-600">{t('po.form.supplier')}</label>
          <SupplierPicker
            value={supplier}
            autoFocus={!poId}
            onPicked={(s) => {
              setSupplier(s)
              if (s && lines.length === 1 && !lines[0].item) {
                focusItem(lines[0].key)
              }
            }}
          />
        </section>

        {/* 商品行 */}
        <section className="mb-5">
          <div className="mb-2 flex items-center justify-between">
            <label className="text-sm font-medium text-slate-600">{t('po.form.lines')}</label>
            <span className="text-xs text-slate-400">{t('po.form.kbd_hint')}</span>
          </div>

          {/* 表头（桌面） */}
          <div className="hidden grid-cols-[28px_1fr_1.6fr_80px_90px_90px_40px] gap-2 px-2 pb-1 text-xs text-slate-400 md:grid">
            <span />
            <span>{t('po.form.col.item_code')}</span>
            <span>{t('po.form.col.description')}</span>
            <span className="text-right">{t('po.form.qty')}</span>
            <span className="text-right">{t('po.form.col.price_rm')}</span>
            <span className="text-right">{t('po.form.uom')}</span>
            <span />
          </div>

          <div className="space-y-2">
            {lines.map((l, idx) => (
              <LineRow
                key={l.key}
                line={l}
                index={idx}
                frozen={frozen}
                dragging={dragIndex === idx}
                dropTarget={dropIndex === idx && dragIndex !== idx}
                refs={lineRefs.current[l.key] ?? (lineRefs.current[l.key] = { item: null, qty: null, price: null })}
                onPickItem={(item) => pickItem(l.key, item)}
                onNewItem={IS_PREVIEW_SCHEMA && !frozen ? (name) => openNewItem(l.key, name) : undefined}
                onChange={(patch) => updateLine(l.key, patch)}
                onRemove={() => removeLine(l.key)}
                onQtyEnter={() => focusPrice(l.key)}
                onPriceEnter={() => {
                  const isLast = idx === lines.length - 1
                  if (isLast) {
                    addLine()
                  } else {
                    focusItem(lines[idx + 1].key)
                  }
                }}
                canRemove={lines.length > 1}
                onDragStart={() => handleDragStart(idx)}
                onDragOver={() => handleDragOver(idx)}
                onDrop={() => handleDrop(idx)}
                onDragEnd={handleDragEnd}
                onMoveUp={() => moveLine(idx, idx - 1)}
                onMoveDown={() => moveLine(idx, idx + 1)}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={addLine}
            className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-emerald-600 hover:bg-emerald-50"
          >
            <Plus className="h-4 w-4" /> {t('po.form.add_line')}
          </button>
        </section>

        {/* 备注 */}
        <section className="mb-6">
          <label className="mb-1.5 block text-sm font-medium text-slate-600">{t('po.form.notes')}</label>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t('po.form.notes_placeholder')}
            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
        </section>

        {/* 底部操作 */}
        <div className="sticky bottom-0 -mx-4 flex items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:mx-0 md:rounded-b-2xl">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              {copied ? t('po.form.copied') : t('po.form.copy')}
            </button>
            {savedPoId && !locked && (
              <button
                type="button"
                onClick={handleDelete}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-medium text-red-500 hover:bg-red-50"
              >
                <Trash2 className="h-4 w-4" /> {t('common.delete')}
              </button>
            )}
          </div>
          <div className="flex items-center gap-3">
            {draftSavedAt !== null && !locked && (
              <span className="hidden text-xs text-slate-400 sm:inline">
                {t('po.draft.autosaved', { time: formatDraftTime(draftSavedAt) })}
              </span>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || locked}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {t('common.save')}
            </button>
          </div>
        </div>
      </div>

      {newItemFor && supplier && (
        <NewItemModal
          supplier={supplier}
          initialName={newItemFor.name}
          onClose={() => setNewItemFor(null)}
          onCreated={onNewItemCreated}
          onUseExisting={(item) => addNewItemToLine(item, item.cost != null ? String(item.cost) : '')}
        />
      )}

      {/* 开单人选择 */}
      {showPersonPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <h3 className="mb-3 text-base font-semibold text-slate-900">{t('po.form.picker.title')}</h3>
            <div className="space-y-2">
              {CREATED_BY_OPTIONS.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => pickPerson(name)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-left text-sm font-medium text-slate-700 hover:border-emerald-300 hover:bg-emerald-50"
                >
                  {name}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowPersonPicker(false)}
              className="mt-3 w-full rounded-xl px-4 py-2 text-sm text-slate-500 hover:bg-slate-100"
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// 商品行
// ---------------------------------------------------------------------------

function LineRow({
  line,
  index,
  frozen,
  dragging,
  dropTarget,
  refs,
  onPickItem,
  onNewItem,
  onChange,
  onRemove,
  onQtyEnter,
  onPriceEnter,
  canRemove,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onMoveUp,
  onMoveDown,
}: {
  line: EditableLine
  index: number
  frozen: boolean
  dragging: boolean
  dropTarget: boolean
  refs: { item: HTMLInputElement | null; qty: HTMLInputElement | null; price: HTMLInputElement | null }
  onPickItem: (item: Item) => void
  onNewItem?: (name: string) => void
  onChange: (patch: Partial<EditableLine>) => void
  onRemove: () => void
  onQtyEnter: () => void
  onPriceEnter: () => void
  canRemove: boolean
  onDragStart: () => void
  onDragOver: () => void
  onDrop: () => void
  onDragEnd: () => void
  onMoveUp: () => void
  onMoveDown: () => void
}) {
  const [results, setResults] = useState<Item[]>([])
  const [open, setOpen] = useState(false)
  const [searching, setSearching] = useState(false)
  const [highlight, setHighlight] = useState(0)

  useEffect(() => {
    const q = line.itemQuery.trim()
    if (!q || line.item) {
      setResults([])
      setOpen(false)
      return
    }
    setSearching(true)
    const t = setTimeout(async () => {
      try {
        const r = await searchItems(q)
        setResults(r)
        setOpen(true) // 没有结果也打开：里面有「新增货品」按钮
        setHighlight(0)
      } catch {
        /* 忽略 */
      }
      setSearching(false)
    }, 250)
    return () => clearTimeout(t)
  }, [line.itemQuery, line.item])

  function pick(item: Item) {
    onPickItem(item)
    setResults([])
    setOpen(false)
  }

  function onItemKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && line.item) {
      // 已选中商品时按 Enter → 跳到数量
      e.preventDefault()
      onQtyEnter()
      return
    }
    if (!open || results.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlight((h) => Math.min(h + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlight((h) => Math.max(h - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      pick(results[highlight])
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  return (
    <div
      className={`relative flex rounded-xl border bg-white transition-all ${
        dragging
          ? 'z-10 scale-[1.02] border-emerald-400 shadow-xl ring-2 ring-emerald-400'
          : dropTarget
            ? 'border-emerald-400 ring-2 ring-emerald-100'
            : 'border-slate-200'
      }`}
      onDragOver={(e) => {
        e.preventDefault()
        onDragOver()
      }}
      onDrop={(e) => {
        e.preventDefault()
        onDrop()
      }}
    >
      {/* 左把手栏：拖曳 + 上移/下移 */}
      <div className="flex w-8 shrink-0 flex-col items-center justify-center gap-1 rounded-l-xl border-r border-slate-100 bg-slate-50 py-2">
        {frozen ? (
          <Lock className="h-4 w-4 text-slate-300" aria-label={t('po.aria.locked_sort')} />
        ) : (
          <>
            <button
              type="button"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'move'
                onDragStart()
              }}
              onDragEnd={onDragEnd}
              className="cursor-grab rounded p-0.5 text-slate-300 hover:text-slate-500 active:cursor-grabbing"
              aria-label={t('po.aria.drag')}
              title={t('po.aria.drag')}
            >
              <GripVertical className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onMoveUp}
              disabled={index === 0}
              className="rounded p-0.5 text-slate-300 hover:bg-slate-100 hover:text-slate-500 disabled:opacity-30"
              aria-label={t('po.aria.move_up')}
              title={t('po.aria.move_up')}
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onMoveDown}
              className="rounded p-0.5 text-slate-300 hover:bg-slate-100 hover:text-slate-500"
              aria-label={t('po.aria.move_down')}
              title={t('po.aria.move_down')}
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>

      {/* 商品行 */}
      <div className="grid flex-1 grid-cols-[1fr_1fr_auto_auto] gap-2 p-3 md:grid-cols-[1fr_1.6fr_80px_90px_90px_40px] md:items-center">
        {/* 商品编号 / 搜索 */}
        <div className="relative col-span-4 md:col-span-1">
          <input
            ref={(el) => {
              refs.item = el
            }}
            value={line.item ? line.item.code : line.itemQuery}
            onChange={(e) => {
              if (line.item) return
              onChange({ itemQuery: e.target.value })
            }}
            onKeyDown={onItemKeyDown}
            onFocus={() => !line.item && line.itemQuery.trim() && setOpen(true)}
            onBlur={() => setOpen(false)}
            placeholder={line.item ? '' : t('po.form.item_search_placeholder')}
            className={`w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 ${
              line.item
                ? 'border-emerald-200 bg-emerald-50 font-medium text-slate-800'
                : 'border-slate-300 bg-white focus:border-emerald-500 focus:ring-emerald-100'
            }`}
          />
          {searching && <Loader2 className="absolute right-2 top-2.5 h-4 w-4 animate-spin text-slate-400" />}
          {open && (
            <ul
              // 拖滚动条/点空白处不让输入框失焦（失焦会收起列表）
              onMouseDown={(e) => e.preventDefault()}
              className="absolute z-20 mt-1 max-h-64 w-72 overflow-auto rounded-xl border border-slate-200 bg-white shadow-lg md:w-96"
            >
              {results.map((it, i) => (
                <li key={it.id}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault()
                      pick(it)
                    }}
                    onMouseEnter={() => setHighlight(i)}
                    className={`w-full px-3 py-2 text-left ${i === highlight ? 'bg-emerald-50' : ''}`}
                  >
                    <div className="text-xs font-semibold text-slate-800">{it.code}</div>
                    <div className="truncate text-xs text-slate-500">{it.description}</div>
                  </button>
                </li>
              ))}
              {results.length === 0 && !searching && (
                <li className="px-3 py-2 text-xs text-slate-400">{t('po.form.item_search_empty')}</li>
              )}
              {onNewItem && !searching && (
                <li className="border-t border-slate-100">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setOpen(false)
                      onNewItem(line.itemQuery.trim())
                    }}
                    className="w-full px-3 py-2.5 text-left text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
                  >
                    {t('newitem.open')}
                  </button>
                </li>
              )}
            </ul>
          )}
        </div>

        {/* 描述 */}
        <div className="col-span-4 md:col-span-1">
          <div className="flex items-center px-1 py-1 text-sm text-slate-600 md:py-2">
            <span className="truncate">{line.item?.description ?? ''}</span>
            {line.item?.isNew && <NewTag />}
          </div>
        </div>

        {/* 数量 */}
        <div>
          <input
            ref={(el) => {
              refs.qty = el
            }}
            value={line.qty}
            onChange={(e) => onChange({ qty: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                onQtyEnter()
              }
            }}
            placeholder={t('po.form.qty')}
            inputMode="decimal"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-right text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
        </div>

        {/* 单价 */}
        <div>
          <input
            ref={(el) => {
              refs.price = el
            }}
            value={line.unitPrice}
            onChange={(e) => onChange({ unitPrice: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                onPriceEnter()
              }
            }}
            placeholder={t('po.form.price')}
            inputMode="decimal"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-right text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
        </div>

        {/* 单位 */}
        <div>
          <div className="px-1 py-2 text-center text-xs text-slate-500 md:text-right">{line.item?.uom ?? ''}</div>
        </div>

        {/* 删除 */}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onRemove}
            disabled={!canRemove}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-red-50 hover:text-red-500 disabled:opacity-30"
            aria-label={t('po.aria.delete_row')}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  )
}
