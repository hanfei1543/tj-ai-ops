import { t } from '@/i18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react'
import {
  approveCombinedPo,
  cancelCombinedPo,
  createCombinedPo,
  getItemByCode,
  getPo,
  getPosByIds,
  IS_PREVIEW_SCHEMA,
  probeWebsitePoDateColumn,
  submitCombinedForApproval,
} from '@/lib/tjPoApi'
import { buildCombinedLines } from '@/lib/core/combine.js'
import { isCombinableSource } from '@/lib/core/gr-form.js'
import type { PoWithLines, SourceRef } from '@/types/tjPo'

const CREATED_BY_OPTIONS = ['Ms Toh', 'Ngam Cheng Jye', 'Keh Lee', 'Ms Teow', 'Ah Huat']

let uid = 0
function nextKey(): string {
  uid += 1
  return `c${Date.now()}_${uid}`
}

interface CombineLine {
  key: string
  item_code: string
  description: string
  uom: string | null
  unit_price: number
  ordered_qty: number // 原订购（多来源合计）
  accepted_qty: string // 实收/批准数量（可编辑）
  note: string // 短缺/损坏/替代/分批等例外备注
  source_refs: SourceRef[]
  is_extra?: boolean // 额外/替代行
}

/** 把多张来源 PO 的明细按 item_code + uom + 单价 合并；规则来自 lib/core/combine（与真实样本脚本同源）。
 * 不同 UOM / 不同单价 / 不同编号一律分开；组顺序 = 首次出现顺序。 */
function buildCombineLines(sourcePos: PoWithLines[]): CombineLine[] {
  return buildCombinedLines(sourcePos).map((g) => ({
    key: nextKey(),
    item_code: g.item_code,
    description: g.description,
    uom: g.uom,
    unit_price: g.unit_price,
    ordered_qty: g.ordered_qty,
    accepted_qty: String(g.accepted_qty),
    note: g.note,
    source_refs: g.source_refs as SourceRef[],
  }))
}

export default function CombinePoPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const ids = useMemo(() => (params.get('ids') ?? '').split(',').filter(Boolean), [params])
  const restoreId = params.get('id')
  const isRestored = !!restoreId

  const [sourcePos, setSourcePos] = useState<PoWithLines[]>([])
  const [lines, setLines] = useState<CombineLine[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // 阶段：building（核对调整）→ pending_approval（待审批）→ confirmed（已冻结）
  const [phase, setPhase] = useState<'building' | 'pending_approval' | 'confirmed'>('building')
  // 按 ID 恢复的合并单只读：合同没有 combine_update，不能假装本地改动已保存
  const canEditLines = phase === 'building' && !isRestored
  const [combinedPoId, setCombinedPoId] = useState<string | null>(null)
  const [combinedPoNumber, setCombinedPoNumber] = useState('')

  const [deliveryOrderNo, setDeliveryOrderNo] = useState('')
  const [checkedBy, setCheckedBy] = useState('')
  // 合并单没有既定业务日期：由开单/核对人显式填 Website PO Date（yyyy-MM-dd），缺失不允许提交审批
  const [websitePoDate, setWebsitePoDate] = useState('')
  const [dateColumnReady, setDateColumnReady] = useState(true)

  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)

  const [showApproverPicker, setShowApproverPicker] = useState(false)
  const [showCreatorPicker, setShowCreatorPicker] = useState(false)

  const linesRef = useRef(lines)
  useEffect(() => {
    linesRef.current = lines
  }, [lines])

  // 已有合并单：按 ID 恢复/查看（冻结字段不重写，只按 status 展示/继续）
  useEffect(() => {
    let mounted = true
    if (restoreId) {
      getPo(restoreId)
        .then((po) => {
          if (!mounted) return
          if (po.po_type !== 'combined') {
            setError(t('combine.err.not_combined', { po_id: po.po_id }))
            return
          }
          setSourcePos([po])
          setCombinedPoId(po.id)
          setCombinedPoNumber(po.po_id)
          setWebsitePoDate(po.website_po_date ?? '')
          setCheckedBy(po.checked_by ?? '')
          setDeliveryOrderNo(po.delivery_order_no ?? '')
          setPhase(
            po.status === 'confirmed'
              ? 'confirmed'
              : po.status === 'pending_approval'
                ? 'pending_approval'
                : 'building',
          )
          setLines(
            (po.lines ?? []).map((l) => ({
              key: nextKey(),
              item_code: l.item_code,
              description: l.description,
              uom: l.uom ?? null,
              unit_price: Number(l.unit_price),
              ordered_qty: Number(l.original_qty ?? l.qty),
              accepted_qty: String(l.accepted_qty ?? l.qty ?? ''),
              note: l.note ?? '',
              source_refs: (l.source_refs ?? []) as SourceRef[],
              is_extra: (l.source_refs ?? []).length === 0,
            })),
          )
        })
        .catch((e) => mounted && setError(e.message))
        .finally(() => mounted && setLoading(false))
      return () => {
        mounted = false
      }
    }
    if (ids.length === 0) {
      setError(t('combine.err.no_selection'))
      setLoading(false)
      return
    }
    getPosByIds(ids)
      .then((pos) => {
        if (!mounted) return
        // 校验相同供应商
        const codes = new Set(pos.map((p) => p.supplier_code))
        if (codes.size !== 1) {
          setError(t('po.list.err.supplier_mismatch'))
          setLoading(false)
          return
        }
        // 校验均为可合并来源：standard、confirmed、未冻结（后端同样拒绝其它组合）
        const bad = pos.filter((p) => !isCombinableSource(p))
        if (bad.length) {
          setError(
            t('combine.err.bad_sources', { list: bad
              .map((p) => `${p.po_id}（${p.po_type}/${p.status}${p.frozen ? t('po.badge.frozen_suffix') : ''}）`)
              .join('、') }),
          )
          setLoading(false)
          return
        }
        setSourcePos(pos)
        setLines(buildCombineLines(pos))
      })
      .catch((e) => mounted && setError(e.message))
      .finally(() => mounted && setLoading(false))
    return () => {
      mounted = false
    }
  }, [ids, restoreId])

  // 日期列是否已随迁移上线（未上线时提示：填了也不会保存，导出仍需补录）
  useEffect(() => {
    let mounted = true
    probeWebsitePoDateColumn()
      .then((ok) => mounted && setDateColumnReady(ok))
      .catch(() => mounted && setDateColumnReady(false))
    return () => {
      mounted = false
    }
  }, [])

  const supplierName = sourcePos[0]?.supplier_name ?? ''
  const supplierCode = sourcePos[0]?.supplier_code ?? ''
  const sourceLabels = isRestored
    ? (sourcePos[0]?.source_po_ids ?? [])
    : sourcePos.map((p) => p.po_id)

  function updateLine(key: string, patch: Partial<CombineLine>) {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  }

  function moveLine(from: number, to: number) {
    const ls = linesRef.current
    if (from < 0 || to < 0 || from >= ls.length || to >= ls.length || from === to) return
    const next = [...ls]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    setLines(next)
  }

  function removeLine(key: string) {
    setLines((ls) => ls.filter((l) => l.key !== key))
  }

  function addExtraLine() {
    setLines((ls) => [
      ...ls,
      {
        key: nextKey(),
        item_code: '',
        description: '',
        uom: null,
        unit_price: 0,
        ordered_qty: 0,
        accepted_qty: '',
        note: '',
        source_refs: [],
        is_extra: true,
      },
    ])
  }

  // 额外/替代行：输入 item code 后自动查商品带出描述/UOM/成本
  async function lookupExtraLine(key: string, code: string) {
    if (!code.trim()) return
    const item = await getItemByCode(code.trim()).catch(() => null)
    if (item) {
      updateLine(key, {
        item_code: item.code,
        description: item.description,
        uom: item.uom,
        unit_price: item.cost != null ? Number(item.cost) : 0,
      })
    }
  }

  function validLines(): { input: Parameters<typeof createCombinedPo>[2]; ok: boolean } {
    const bad = lines.filter((l) => !l.item_code.trim() || !l.description.trim())
    if (bad.length) {
      setError(t('combine.err.missing_fields'))
      return { input: [], ok: false }
    }
    const input = lines.map((l) => {
      const acc = parseFloat(l.accepted_qty)
      return {
        item_code: l.item_code,
        description: l.description,
        uom: l.uom,
        qty: Number.isFinite(acc) && acc >= 0 ? acc : 0,
        unit_price: Number(l.unit_price),
        original_qty: l.ordered_qty,
        accepted_qty: Number.isFinite(acc) && acc >= 0 ? acc : 0,
        note: l.note || null,
        source_refs: l.source_refs,
      }
    })
    return { input, ok: true }
  }

  async function handleSubmitForApproval(creator: string) {
    setShowCreatorPicker(false)
    const { input, ok } = validLines()
    if (!ok) return
    const date = websitePoDate.trim()
    // Website PO Date 必填：不能默认当天或跳过选择。
    if (!date) {
      setError(t('combine.err.date_required'))
      return
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError(t('combine.err.date_format'))
      return
    }
    setBusy(true)
    setError('')
    try {
      // 从 DB 按 ID 恢复的合并单：直接提交已存在的草稿（不重新建单，避免重复）
      const header = combinedPoId
        ? { id: combinedPoId, po_id: combinedPoNumber }
        : await createCombinedPo(
            { id: '', code: supplierCode, name: supplierName },
            sourcePos,
            input,
            creator,
            date,
          )
      await submitCombinedForApproval(header.id, checkedBy || creator, deliveryOrderNo)
      setCombinedPoId(header.id)
      setCombinedPoNumber(header.po_id)
      setPhase('pending_approval')
    } catch (e: any) {
      setError(e.message || t('combine.err.submit_failed'))
    } finally {
      setBusy(false)
    }
  }

  async function handleApprove(approver: string) {
    setShowApproverPicker(false)
    if (!combinedPoId) return
    // 批准快照（v2）由 API 从数据库读回 header + lines 计算，页面不再拼 hash：
    // 页面 lines 可能未保存/被本地改动，不能作为冻结依据。
    setBusy(true)
    setError('')
    try {
      await approveCombinedPo(combinedPoId, approver)
      setPhase('confirmed')
    } catch (e: any) {
      setError(e.message || t('combine.err.approve_failed'))
    } finally {
      setBusy(false)
    }
  }

  async function handleCancel() {
    if (!combinedPoId) {
      navigate('/tj-po-system')
      return
    }
    if (!window.confirm(t('combine.confirm.cancel'))) return
    setBusy(true)
    setError('')
    try {
      await cancelCombinedPo(combinedPoId)
      navigate('/tj-po-system')
    } catch (e: any) {
      setError(e.message || t('combine.err.cancel_failed'))
      setBusy(false)
    }
  }

  // 导出 GR 收货数据包已从员工界面移除（Excel 下载入口停用）；内部生成函数保留在 lib/tjPoExcel。

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> {t('common.loading')}
      </div>
    )
  }

  if (error && phase === 'building' && sourcePos.length === 0) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-6 md:px-8">
        <div className="mx-auto max-w-3xl">
          <button
            type="button"
            onClick={() => navigate('/tj-po-system')}
            className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="h-4 w-4" /> {t('common.back')}
          </button>
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        </div>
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
            onClick={() => navigate('/tj-po-system')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="h-4 w-4" /> {t('common.back')}
          </button>
          <h1 className="whitespace-nowrap text-lg font-bold text-slate-900">{t('combine.title')}</h1>
          <div className="w-16" />
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        )}

        {/* 汇总头 */}
        <div className="mb-5 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold text-slate-800">{supplierName}</div>
              <div className="text-xs text-slate-400">{supplierCode}</div>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-400">{t('combine.source_pos')}</div>
              <div className="font-mono text-sm font-semibold text-slate-700">
                {sourceLabels.join(' + ') || '—'}
              </div>
            </div>
          </div>
          {combinedPoNumber && (
            <div className="mt-2 border-t border-slate-100 pt-2 text-sm">
              {t('combine.no_label')}<span className="font-mono font-semibold text-emerald-700">{combinedPoNumber}</span>
              {phase === 'confirmed' && <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700">{t('combine.badge.frozen')}</span>}
              {phase === 'pending_approval' && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">{t('po.badge.pending_approval')}</span>}
              <div className="mt-2 text-slate-700">
                {t('combine.website_po_date')}<span className="font-mono font-semibold">{websitePoDate}</span>
                {phase === 'confirmed' && <span className="ml-2 text-xs text-slate-500">{t('combine.frozen_with_lines')}</span>}
              </div>
            </div>
          )}
        </div>

        {isRestored && (
          <div className="mb-4 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs text-slate-600">
            {t('combine.restored_notice', { po_id: combinedPoNumber })}
          </div>
        )}

        {/* 明细表 */}
        <section className="mb-5">
          <div className="mb-2 flex items-center justify-between">
            <label className="text-sm font-medium text-slate-600">{t('combine.lines_title')}</label>
            {canEditLines && (
              <button
                type="button"
                onClick={addExtraLine}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-emerald-600 hover:bg-emerald-50"
              >
                <Plus className="h-3.5 w-3.5" /> {t('combine.add_extra')}
              </button>
            )}
          </div>

          <div className="hidden grid-cols-[28px_1fr_1.6fr_70px_80px_80px_90px_1.2fr_36px] gap-2 px-2 pb-1 text-xs text-slate-400 md:grid">
            <span />
            <span>{t('po.form.col.item_code')}</span>
            <span>{t('po.form.col.description')}</span>
            <span className="text-right">{t('common.col.price')}</span>
            <span className="text-right">{t('common.ordered')}</span>
            <span className="text-right">{t('common.accepted')}</span>
            <span>{t('combine.col.source_po')}</span>
            <span>{t('common.remark')}</span>
            <span />
          </div>

          <div className="space-y-2">
            {lines.map((l, idx) => {
              const shortage = l.ordered_qty - (parseFloat(l.accepted_qty) || 0)
              return (
                <div
                  key={l.key}
                  className={`relative flex rounded-xl border bg-white transition-all ${
                    dragIndex === idx
                      ? 'z-10 scale-[1.02] border-emerald-400 shadow-xl ring-2 ring-emerald-400'
                      : dropIndex === idx && dragIndex !== idx
                        ? 'border-emerald-400 ring-2 ring-emerald-100'
                        : 'border-slate-200'
                  }`}
                  onDragOver={(e) => {
                    e.preventDefault()
                    if (dragIndex !== null) setDropIndex(idx)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    if (dragIndex !== null) {
                      moveLine(dragIndex, idx)
                    }
                    setDragIndex(null)
                    setDropIndex(null)
                  }}
                >
                  {/* 把手 */}
                  <div className="flex w-8 shrink-0 flex-col items-center justify-center gap-1 rounded-l-xl border-r border-slate-100 bg-slate-50 py-2">
                    {canEditLines ? (
                      <>
                        <button
                          type="button"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = 'move'
                            setDragIndex(idx)
                          }}
                          onDragEnd={() => {
                            setDragIndex(null)
                            setDropIndex(null)
                          }}
                          className="cursor-grab rounded p-0.5 text-slate-300 hover:text-slate-500 active:cursor-grabbing"
                          aria-label={t('po.aria.drag')}
                          title={t('po.aria.drag')}
                        >
                          <GripVertical className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveLine(idx, idx - 1)}
                          disabled={idx === 0}
                          className="rounded p-0.5 text-slate-300 hover:bg-slate-100 hover:text-slate-500 disabled:opacity-30"
                          aria-label={t('po.aria.move_up')}
                        >
                          <ChevronUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveLine(idx, idx + 1)}
                          className="rounded p-0.5 text-slate-300 hover:bg-slate-100 hover:text-slate-500"
                          aria-label={t('po.aria.move_down')}
                        >
                          <ChevronDown className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <Check className="h-4 w-4 text-emerald-400" />
                    )}
                  </div>

                  {/* 内容 */}
                  <div className="grid flex-1 grid-cols-[1fr_1fr_auto_auto] gap-2 p-3 md:grid-cols-[1fr_1.6fr_70px_80px_80px_90px_1.2fr_36px] md:items-center">
                    {/* 编号 */}
                    {l.is_extra && canEditLines ? (
                      <input
                        value={l.item_code}
                        onChange={(e) => updateLine(l.key, { item_code: e.target.value })}
                        onBlur={(e) => lookupExtraLine(l.key, e.target.value)}
                        placeholder="Item Code"
                        className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-emerald-500"
                      />
                    ) : (
                      <div className="font-mono text-sm font-medium text-slate-800">{l.item_code}</div>
                    )}

                    {/* 描述 */}
                    {l.is_extra && canEditLines ? (
                      <input
                        value={l.description}
                        onChange={(e) => updateLine(l.key, { description: e.target.value })}
                        placeholder="Description"
                        className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-emerald-500"
                      />
                    ) : (
                      <div className="truncate text-sm text-slate-600">{l.description}</div>
                    )}

                    {/* 单价 */}
                    <div className="text-right text-sm text-slate-600">{Number(l.unit_price).toFixed(2)}</div>

                    {/* 订购 */}
                    <div className="text-right text-sm text-slate-600">
                      {l.ordered_qty}
                      {l.uom ? <span className="text-xs text-slate-400"> {l.uom}</span> : null}
                    </div>

                    {/* 实收（可编辑） */}
                    {canEditLines ? (
                      <input
                        value={l.accepted_qty}
                        onChange={(e) => updateLine(l.key, { accepted_qty: e.target.value })}
                        inputMode="decimal"
                        placeholder={t('common.accepted')}
                        className={`w-full rounded-lg border px-2 py-1.5 text-right text-sm outline-none focus:ring-2 ${
                          shortage > 0 ? 'border-amber-300 bg-amber-50 focus:border-amber-500' : 'border-slate-300 focus:border-emerald-500'
                        }`}
                      />
                    ) : (
                      <div className="text-right text-sm font-semibold text-slate-800">{parseFloat(l.accepted_qty) || 0}</div>
                    )}

                    {/* 来源 */}
                    <div className="truncate font-mono text-xs text-slate-400" title={l.source_refs.map((r) => `${r.po_number}:${r.qty}`).join(', ')}>
                      {l.source_refs.map((r) => r.po_number).join(', ')}
                    </div>

                    {/* 备注 */}
                    {canEditLines ? (
                      <input
                        value={l.note}
                        onChange={(e) => updateLine(l.key, { note: e.target.value })}
                        placeholder={shortage > 0 ? t('combine.undelivered', { shortage: shortage }) : t('common.remark')}
                        className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-emerald-500"
                      />
                    ) : (
                      <div className="truncate text-xs text-slate-500">{l.note || (shortage > 0 ? t('combine.undelivered', { shortage: shortage }) : '')}</div>
                    )}

                    {/* 删除（仅额外行可删） */}
                    {canEditLines && l.is_extra ? (
                      <div className="flex justify-end">
                        <button type="button" onClick={() => removeLine(l.key)} className="rounded-lg p-1.5 text-slate-300 hover:bg-red-50 hover:text-red-500" aria-label={t('common.delete')}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <div />
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        {/* 送货单号 + 核对人（building 阶段） */}
        {phase === 'building' && (
          <section className="mb-6 space-y-3">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-600">
                {t('combine.website_po_date_label')}
              </label>
              <input
                type="date"
                value={websitePoDate}
                onChange={(e) => setWebsitePoDate(e.target.value)}
                disabled={isRestored}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-50"
              />
              <p className="mt-1 text-xs text-slate-500">
                {t('combine.website_po_date_hint')}
                {!dateColumnReady && (
                  <span className="font-medium text-amber-600">
                    {' '}
                    {t('combine.date_column_missing')}
                  </span>
                )}
              </p>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-600">{t('combine.do_label')}</label>
              <input
                value={deliveryOrderNo}
                onChange={(e) => setDeliveryOrderNo(e.target.value)}
                placeholder={t('combine.do_placeholder')}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-600">{t('combine.checked_by')}</label>
              <div className="flex flex-wrap gap-2">
                {CREATED_BY_OPTIONS.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setCheckedBy(name)}
                    className={`rounded-full border px-3 py-1.5 text-sm font-medium ${
                      checkedBy === name ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* 底部操作 */}
        <div className="sticky bottom-0 -mx-4 flex items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:mx-0">
          <div>
            {phase === 'pending_approval' && (
              <button
                type="button"
                onClick={handleCancel}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-medium text-red-500 hover:bg-red-50 disabled:opacity-50"
              >
                {t('combine.btn.cancel')}
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            {phase === 'building' && (
              <button
                type="button"
                onClick={() => setShowCreatorPicker(true)}
                disabled={busy || !checkedBy || !websitePoDate || !dateColumnReady}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {t('combine.btn.submit_approval')}
              </button>
            )}
            {phase === 'pending_approval' && (
              <button
                type="button"
                onClick={() => setShowApproverPicker(true)}
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {t('combine.btn.approve')}
              </button>
            )}
            {phase === 'confirmed' && (
              <>
                <button
                  type="button"
                  onClick={() => navigate(`/tj-po-system/receipts/new?po_ids=${combinedPoId}`)}
                  disabled={!IS_PREVIEW_SCHEMA || !combinedPoId}
                  title={IS_PREVIEW_SCHEMA ? t('po.list.register_title_preview') : t('po.editor.confirmed_title_prod')}
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                >
                  {/* 登记本次收货：仅在预览环境启用。 */}
                    {t('po.list.btn.register_receipt')}
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/tj-po-system')}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
                >
                  {t('combine.btn.done')}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 开单人选择 */}
      {showCreatorPicker && (
        <PickerModal
          title={t('combine.picker.creator')}
          options={CREATED_BY_OPTIONS}
          onPick={(n) => handleSubmitForApproval(n)}
          onCancel={() => setShowCreatorPicker(false)}
        />
      )}
      {showApproverPicker && (
        <PickerModal
          title={t('shell.role.approver')}
          options={CREATED_BY_OPTIONS}
          onPick={(n) => handleApprove(n)}
          onCancel={() => setShowApproverPicker(false)}
        />
      )}
    </div>
  )
}

function PickerModal({
  title,
  options,
  onPick,
  onCancel,
}: {
  title: string
  options: string[]
  onPick: (name: string) => void
  onCancel: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
        <h3 className="mb-3 text-base font-semibold text-slate-900">{title}</h3>
        <div className="space-y-2">
          {options.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => onPick(name)}
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-left text-sm font-medium text-slate-700 hover:border-emerald-300 hover:bg-emerald-50"
            >
              {name}
            </button>
          ))}
        </div>
        <button type="button" onClick={onCancel} className="mt-3 w-full rounded-xl px-4 py-2 text-sm text-slate-500 hover:bg-slate-100">
          {t('common.cancel')}
        </button>
      </div>
    </div>
  )
}
