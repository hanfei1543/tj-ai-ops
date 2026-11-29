import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, ShieldCheck } from 'lucide-react'
import { approveReceipt, getReceipt, releaseReceipt, setPoMapping } from '@/lib/tjGrApi'
import {
  buildMappingEvidence,
  documentNumbersPresent,
  receiptRedoLock,
  receiptStatusBadge,
  taskStatusBadge,
} from '@/lib/core/gr-form.js'
import type { GrCapabilities } from '@/lib/core/gr-form.js'
import type { GrIdentity } from '@/lib/grAuth'
import type { GrReceiptEvent, GrTask } from '@/types/tjGr'

function fmt(iso?: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function shortId(id: string): string {
  return id.length > 8 ? `${id.slice(0, 8)}…` : id
}

/** 显示「来源采购单」：优先用 PO 编号（PO-000044），退回短 UUID（服务端未返回编号时） */
function poNumbersLabel(poIds?: string[] | null, poNumbers?: string[] | null): string {
  const nums = Array.isArray(poNumbers) ? poNumbers.filter(Boolean) : []
  if (nums.length > 0) return nums.join(' + ')
  return (poIds ?? []).map(shortId).join(' + ') || '—'
}

function warningText(w: unknown): string {
  if (typeof w === 'string') return w
  if (w && typeof w === 'object') {
    const o = w as Record<string, unknown>
    const code = String(o.code ?? '')
    const detail = o.detail ?? o.message
    const plain = EXCEPTION_TEXT[code]
    if (detail) return `${plain ?? '提醒'}：${typeof detail === 'string' ? detail : JSON.stringify(detail)}`
    return plain ?? '提醒'
  }
  return String(w ?? '')
}

const EXCEPTION_TEXT: Record<string, string> = {
  OVER_DELIVERY: '实收超过订购数量',
  EXTRA_LINE: '多出采购单以外的行',
  DUPLICATE_DOCUMENT: '疑似重复单据（同一发票号已收过货）',
  GR_EXTRA_ASSIGNMENT_REQUIRED: '缺少对应的采购单来源',
}

function exceptionText(x: { code?: string; detail?: unknown }): string {
  const plain = EXCEPTION_TEXT[String(x.code ?? '')] ?? '异常'
  const detail = x.detail
  if (!detail) return plain
  return `${plain}：${typeof detail === 'string' ? detail : JSON.stringify(detail)}`
}

interface MappingDraft {
  irsPoNo: string
  evidenceRef: string
  method: string
  confirmed: boolean
}

const EMPTY_MAPPING: MappingDraft = { irsPoNo: '', evidenceRef: '', method: '', confirmed: false }

export default function ReceiptDetailPage({ identity, caps }: { identity: GrIdentity; caps: GrCapabilities }) {
  const { receiptId } = useParams()
  const [event, setEvent] = useState<GrReceiptEvent | null>(null)
  const [tasks, setTasks] = useState<GrTask[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<'' | 'approve' | 'release'>('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reviewNote, setReviewNote] = useState('')
  const [allowExceptions, setAllowExceptions] = useState(false)
  const [missingMappings, setMissingMappings] = useState<string[]>([])
  const [mappingDrafts, setMappingDrafts] = useState<Record<string, MappingDraft>>({})
  const [mappingBusy, setMappingBusy] = useState('')

  const load = useCallback(async () => {
    if (!receiptId) return
    setLoading(true)
    setError('')
    try {
      const ev = await getReceipt(receiptId)
      setEvent(ev)
      setTasks(ev.tasks ?? [])
      setMissingMappings(ev.missing_mappings ?? [])
      setReviewNote(ev.review_note ?? '')
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取收货事件失败')
    } finally {
      setLoading(false)
    }
  }, [receiptId])

  useEffect(() => {
    void load()
  }, [load])

  const redoLock = receiptRedoLock(event)

  async function handleApprove() {
    if (!event || busy) return
    if (redoLock) {
      setError(redoLock.message)
      return
    }
    const exceptions = Array.isArray(event.exceptions) ? event.exceptions : []
    if (exceptions.length > 0 && allowExceptions && !reviewNote.trim()) {
      setError('存在超收/额外行：批准必须填写复核说明（review_note）')
      return
    }
    if (exceptions.length > 0 && !allowExceptions) {
      setError('存在超收/额外行：请先逐条核对并勾选「确认例外」再批准')
      return
    }
    setBusy('approve')
    setError('')
    setNotice('')
    try {
      const ev = await approveReceipt({
        id: event.id,
        revision: event.revision,
        allow_exceptions: allowExceptions,
        review_note: reviewNote,
      })
      setEvent(ev)
      setNotice('已批准。接下来会自动提交录入。')
    } catch (e) {
      setError(e instanceof Error ? e.message : '批准失败（请刷新核对服务端状态）')
    } finally {
      setBusy('')
    }
  }

  async function handleRelease() {
    if (!event || busy) return
    if (redoLock) {
      setError(redoLock.message)
      return
    }
    if (!documentNumbersPresent(event)) {
      setError('提交前必须至少填一项发票号或送货单号（两项都空只能存草稿）')
      return
    }
    setBusy('release')
    setError('')
    setNotice('')
    try {
      const res = await releaseReceipt({ id: event.id })
      setEvent(res.event)
      setTasks(res.tasks.length > 0 ? res.tasks : (res.event.tasks ?? []))
      setMissingMappings(res.missing_mappings.length > 0 ? res.missing_mappings : (res.event.missing_mappings ?? []))
      if (res.missing_mappings.length > 0) {
        setNotice('这些采购单还没有对应的 IRS 单号，填上就能继续。')
      } else {
        setNotice('已提交，系统会去 IRS 录入；完成后这里会显示收货单号。')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '提交失败，请刷新后再试（不要重复提交）')
    } finally {
      setBusy('')
    }
  }

  function patchMapping(poId: string, patch: Partial<MappingDraft>) {
    setMappingDrafts((m) => ({ ...m, [poId]: { ...(m[poId] ?? EMPTY_MAPPING), ...patch } }))
  }

  async function handleSaveMapping(poHeaderId: string) {
    const draft = mappingDrafts[poHeaderId] ?? EMPTY_MAPPING
    // 编号原样保存：trim 只用来判空，不改写号码
    if (!draft.irsPoNo.trim()) {
      setError('请填写 IRS 采购单号')
      return
    }
    let evidence: ReturnType<typeof buildMappingEvidence>
    try {
      evidence = buildMappingEvidence({
        checkedBy: identity.displayName || identity.email,
        evidenceRef: draft.evidenceRef,
        method: draft.method,
        confirmed: draft.confirmed,
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : '映射证据不足')
      return
    }
    setMappingBusy(poHeaderId)
    setError('')
    setNotice('')
    try {
      await setPoMapping({
        po_header_id: poHeaderId,
        irs_po_no: draft.irsPoNo,
        evidence,
      })
      setNotice('进货系统采购单号已登记（含可核查证据）。请重新点「发任务给电脑」生成任务。')
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : '映射登记失败')
    } finally {
      setMappingBusy('')
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> 加载收货事件…
      </div>
    )
  }
  if (!event) {
    return (
      <div className="mx-auto max-w-3xl">
        <Link to="/tj-po-system/receipts" className="text-sm text-slate-500 hover:underline">
          ← 返回收货列表
        </Link>
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error || '收货事件不存在'}
        </div>
      </div>
    )
  }

  const badge = receiptStatusBadge(event.status)
  const canApproveNow =
    caps.canApprove && !redoLock && (event.status === 'submitted' || event.status === 'needs_review')
  const canReleaseNow =
    caps.canRelease &&
    !redoLock &&
    (event.status === 'approved' || event.status === 'waiting_mapping')
  const canEditNow =
    !redoLock && (event.status === 'draft' || event.status === 'needs_review')
  const warnings = Array.isArray(event.warnings) ? event.warnings : []
  const extraLines = (event.lines ?? []).filter(
    (l) => (l.sources ?? l.source_allocations ?? []).length === 0,
  )
  // IRS 收货单号只来自处理记录
  const grnNo = tasks.find((t) => t.irs_grn_no)?.irs_grn_no ?? ''

  return (
    <div>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/tj-po-system/receipts" className="text-xs text-slate-500 hover:underline">
            ← 返回收货列表
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">收货详情</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            {grnNo && <span className="text-sm font-semibold text-slate-900">IRS 收货单号 {grnNo}</span>}
            <span className={`rounded-full px-2 py-0.5 font-medium ${badge.cls}`}>{badge.label}</span>
            {event.review_required && (
              <span className="rounded-full bg-red-100 px-2 py-0.5 font-medium text-red-700">需人工核对</span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className="h-4 w-4" /> 刷新
        </button>
      </header>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {notice}
        </div>
      )}

      {redoLock && (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <div className="font-semibold">人工核对，不可重做</div>
          <p className="mt-1 text-xs">{redoLock.message}</p>
        </div>
      )}

      {event.review_required && !redoLock && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <div className="font-semibold">需要人工核对</div>
          <p className="mt-1 text-xs">
            本次收货有异常（实收超过订购、多出采购单以外的行、疑似重复单）：请核对后再继续。
          </p>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="mb-4 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
          <div className="font-semibold">服务端警告（{warnings.length}）</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
            {warnings.map((w, i) => (
              <li key={i}>{warningText(w)}</li>
            ))}
          </ul>
        </div>
      )}

      {Array.isArray(event.exceptions) && event.exceptions.length > 0 && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <div className="font-semibold">异常（{event.exceptions.length}）</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
            {event.exceptions.map((x, i) => (
              <li key={`${x.code ?? 'x'}-${i}`}>{exceptionText(x)}</li>
            ))}
          </ul>
        </div>
      )}

      {extraLines.length > 0 && (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          有 {extraLines.length} 行找不到对应的采购单来源：可以保存/审批，但这类行不会自动入账，需要人工处理。
        </div>
      )}

      <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
        <dl className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-3">
          <Field label="采购单号">{poNumbersLabel(event.po_ids, event.po_numbers)}</Field>
          <Field label="供应商">{event.supplier_name ? `${event.supplier_code ?? ''} ${event.supplier_name}` : '—'}</Field>
          <Field label="收货日期">{event.receive_date ?? '—'}</Field>
          <Field label="发票号">{event.invoice_no || '—'}</Field>
          <Field label="送货单号">{event.delivery_order_no || '—'}</Field>
          <Field label="发票日期">{event.invoice_date || '—'}</Field>
          <Field label="登记人">{event.checked_by || '—'}</Field>
          <Field label="审批人">{event.approved_by_name || event.approved_by || '—'}</Field>
          <Field label="批准时间">{fmt(event.approved_at)}</Field>
          <Field label="提交时间">{fmt(event.released_at)}</Field>
          <Field label="异常项数">{typeof event.exception_count === 'number' ? event.exception_count : (event.exceptions?.length ?? 0)}</Field>
          <Field label="备注">{event.note || '—'}</Field>
        </dl>
        <p className="mt-2 text-[11px] text-slate-400">
          发票号或送货单号至少填一项才能提交；两项都空只能存草稿。
        </p>
      </section>

      <section className="mb-4">
        <h2 className="mb-2 text-sm font-semibold text-slate-700">收货明细（{event.lines?.length ?? 0} 行）</h2>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left">#</th>
                <th className="px-3 py-2 text-left">商品编号</th>
                <th className="px-3 py-2 text-left">描述</th>
                <th className="px-3 py-2 text-left">单位</th>
                <th className="px-3 py-2 text-right">订购</th>
                <th className="px-3 py-2 text-right">实收</th>
                <th className="px-3 py-2 text-right">单价</th>
                <th className="px-3 py-2 text-left">来源（采购单 / 数量）</th>
                <th className="px-3 py-2 text-left">备注</th>
              </tr>
            </thead>
            <tbody>
              {(event.lines ?? []).map((l) => (
                <tr key={l.id} className="border-t border-slate-100">
                  <td className="px-3 py-2 text-slate-500">{l.line_no}</td>
                  <td className="px-3 py-2 font-mono text-slate-800">{l.item_code}</td>
                  <td className="px-3 py-2 text-slate-600">{l.description}</td>
                  <td className="px-3 py-2 text-slate-500">{l.uom ?? ''}</td>
                  <td className="px-3 py-2 text-right text-slate-600">{l.ordered_qty}</td>
                  <td className="px-3 py-2 text-right font-semibold text-slate-800">{l.accepted_qty}</td>
                  <td className="px-3 py-2 text-right text-slate-600">{l.unit_price}</td>
                  <td className="px-3 py-2 text-slate-500">
                    {((l.sources ?? l.source_allocations ?? []).length === 0)
                      ? '（无来源，额外行）'
                      : (l.sources ?? l.source_allocations ?? []).map((a) => (
                          <div key={`${a.po_header_id}:${a.po_line_id}`} className="text-[10px]">
                            {a.po_number || shortId(a.po_header_id)} × {a.accepted_qty}
                          </div>
                        ))}
                  </td>
                  <td className="px-3 py-2 text-slate-500">{l.note || ''}</td>
                </tr>
              ))}
              {(event.lines ?? []).length === 0 && (
                <tr>
                  <td colSpan={9} className="px-3 py-6 text-center text-slate-400">没有明细行（草稿）</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mb-4">
        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
          处理记录
        </h2>
        {tasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white py-6 text-center text-xs text-slate-400">
            还没有处理记录
          </div>
        ) : (
          <ul className="space-y-1.5">
            {tasks.map((t) => {
              const tb = taskStatusBadge(t.status)
              return (
                <li key={t.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{tb.label}</span>
                  {t.irs_po_no && <span className="text-slate-600">IRS 采购单号：{t.irs_po_no}</span>}
                  {t.irs_grn_no && <span className="text-slate-600">IRS 收货单号：{t.irs_grn_no}</span>}
                  {t.last_error ? <span className="text-red-600">{t.last_error}</span> : null}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {canApproveNow && (
        <section className="mb-4 rounded-2xl border border-emerald-200 bg-white p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700">
            <ShieldCheck className="h-4 w-4 text-emerald-600" /> 审批
          </h2>
          <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={allowExceptions}
              onChange={(e) => setAllowExceptions(e.target.checked)}
              className="h-4 w-4 accent-emerald-600"
            />
            确认例外（超收/额外行）
          </label>
          <label className="mt-2 block text-xs font-medium text-slate-600">
            复核说明
            <input
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
            />
          </label>
          <button
            type="button"
            onClick={() => void handleApprove()}
            disabled={busy !== ''}
            className="mt-3 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {busy === 'approve' ? <Loader2 className="h-4 w-4 animate-spin" /> : null} 批准
          </button>
        </section>
      )}

      {canReleaseNow && (
        <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-700">提交给系统处理</h2>
          <p className="mt-1 text-xs text-slate-500">把这张收货单交给系统去 IRS 录入。</p>
          <button
            type="button"
            onClick={() => void handleRelease()}
            disabled={busy !== ''}
            className="mt-3 inline-flex items-center gap-2 rounded-xl bg-slate-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
          >
            {busy === 'release' ? <Loader2 className="h-4 w-4 animate-spin" /> : null} 提交处理
          </button>
        </section>
      )}

      {missingMappings.length > 0 && caps.canApprove && !redoLock && (
        <section className="mb-4 rounded-2xl border border-amber-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-700">需要补填 IRS 采购单号（{missingMappings.length}）</h2>
          <p className="mt-1 text-xs text-slate-500">
            这些采购单还没有对应的 IRS 单号，填上才能继续录入。号码按原样保存。
          </p>
          <div className="mt-2 space-y-3">
            {missingMappings.map((poId) => {
              const draft = mappingDrafts[poId] ?? EMPTY_MAPPING
              const ready = draft.irsPoNo.trim() && draft.evidenceRef.trim() && draft.method.trim() && draft.confirmed
              return (
                <div key={poId} className="rounded-xl border border-slate-200 p-3">
                  <div className="mt-0 text-[11px] text-slate-400">采购单</div>
                  <div className="mt-2 grid gap-2 md:grid-cols-3">
                    <label className="block text-[11px] text-slate-500">
                      IRS 采购单号
                      <input
                        value={draft.irsPoNo}
                        onChange={(e) => patchMapping(poId, { irsPoNo: e.target.value })}
                        placeholder="例如 5 / PO-A01"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-emerald-500"
                      />
                    </label>
                    <label className="block text-[11px] text-slate-500">
                      依据（截图编号 / 单据号）
                      <input
                        value={draft.evidenceRef}
                        onChange={(e) => patchMapping(poId, { evidenceRef: e.target.value })}
                        placeholder="例如 IRS 页面截图 20261113-01 / 纸单号"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-emerald-500"
                      />
                    </label>
                    <label className="block text-[11px] text-slate-500">
                      核对方式
                      <input
                        value={draft.method}
                        onChange={(e) => patchMapping(poId, { method: e.target.value })}
                        placeholder="例如 IRS 系统查询 / 纸质单据核对"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-emerald-500"
                      />
                    </label>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={draft.confirmed}
                        onChange={(e) => patchMapping(poId, { confirmed: e.target.checked })}
                        className="h-3.5 w-3.5 accent-emerald-600"
                      />
                      我已核对 IRS 采购单号无误
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleSaveMapping(poId)}
                      disabled={mappingBusy !== '' || !ready}
                      className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
                    >
                      {mappingBusy === poId ? '保存中…' : '登记单号'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {canEditNow && (
        <Link
          to={`/tj-po-system/receipts/${event.id}/edit`}
          className="inline-block rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          继续编辑草稿
        </Link>
      )}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] text-slate-400">{label}</dt>
      <dd className="text-slate-700">{children}</dd>
    </div>
  )
}
