import { t as translate } from '@/i18n'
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
import PriceReviewSection from '@/components/PriceReviewSection'
import PrintChips from '@/components/PrintChips'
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
    if (detail) return `${plain ?? translate('gr.detail.warn_prefix')}：${typeof detail === 'string' ? detail : JSON.stringify(detail)}`
    return plain ?? translate('gr.detail.warn_prefix')
  }
  return String(w ?? '')
}

const EXCEPTION_TEXT: Record<string, string> = {
  OVER_DELIVERY: translate('gr.detail.exc.over_delivery'),
  EXTRA_LINE: translate('gr.detail.exc.extra_line'),
  DUPLICATE_DOCUMENT: translate('gr.detail.exc.duplicate'),
  GR_EXTRA_ASSIGNMENT_REQUIRED: translate('gr.detail.exc.no_source'),
}

function exceptionText(x: { code?: string; detail?: unknown }): string {
  const plain = EXCEPTION_TEXT[String(x.code ?? '')] ?? translate('gr.detail.exc_fallback')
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
      setError(e instanceof Error ? e.message : translate('gr.detail.err.load'))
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
      setError(translate('gr.detail.err.review_note_approve'))
      return
    }
    if (exceptions.length > 0 && !allowExceptions) {
      setError(translate('gr.detail.err.confirm_exceptions'))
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
      setNotice(translate('gr.detail.notice.approved'))
    } catch (e) {
      setError(e instanceof Error ? e.message : translate('gr.detail.err.approve'))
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
      setError(translate('gr.detail.err.doc_numbers'))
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
        setNotice(translate('gr.detail.notice.missing_mapping'))
      } else {
        setNotice(translate('gr.detail.notice.released'))
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : translate('gr.form.err.submit'))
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
      setError(translate('gr.detail.err.irs_po_required'))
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
      setError(e instanceof Error ? e.message : translate('gr.detail.err.mapping_evidence'))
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
      setNotice(translate('gr.detail.notice.mapping_saved'))
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : translate('gr.detail.err.mapping_failed'))
    } finally {
      setMappingBusy('')
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> {translate('gr.detail.loading')}
      </div>
    )
  }
  if (!event) {
    return (
      <div className="mx-auto max-w-3xl">
        <Link to="/tj-po-system/receipts" className="text-sm text-slate-500 hover:underline">
          {translate('gr.form.back_to_list')}
        </Link>
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error || translate('gr.detail.err.not_found')}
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
    event.status === 'approved'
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
            {translate('gr.form.back_to_list')}
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{translate('gr.detail.title')}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            {grnNo && <span className="text-sm font-semibold text-slate-900">{translate('gr.detail.grn_no', { grn_no: grnNo })}</span>}
            <span className={`rounded-full px-2 py-0.5 font-medium ${badge.cls}`}>{badge.label}</span>
            {event.review_required && (
              <span className="rounded-full bg-red-100 px-2 py-0.5 font-medium text-red-700">{translate('gr.detail.review_badge')}</span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className="h-4 w-4" /> {translate('common.refresh')}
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
          <div className="font-semibold">{translate('gr.redo.title')}</div>
          <p className="mt-1 text-xs">{redoLock.message}</p>
        </div>
      )}

      {event.review_required && !redoLock && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <div className="font-semibold">{translate('gr.detail.review_title')}</div>
          <p className="mt-1 text-xs">
            {translate('gr.detail.review_body')}
          </p>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="mb-4 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
          <div className="font-semibold">{translate('gr.detail.warnings_title', { count: warnings.length })}</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
            {warnings.map((w, i) => (
              <li key={i}>{warningText(w)}</li>
            ))}
          </ul>
        </div>
      )}

      {Array.isArray(event.exceptions) && event.exceptions.length > 0 && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <div className="font-semibold">{translate('gr.detail.exceptions_title', { count: event.exceptions.length })}</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
            {event.exceptions.map((x, i) => (
              <li key={`${x.code ?? 'x'}-${i}`}>{exceptionText(x)}</li>
            ))}
          </ul>
        </div>
      )}

      {extraLines.length > 0 && (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          {translate('gr.detail.extra_lines_warn', { count: extraLines.length })}
        </div>
      )}

      <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
        <dl className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-3">
          <Field label={translate('gr.detail.field.po_numbers')}>{poNumbersLabel(event.po_ids, event.po_numbers)}</Field>
          <Field label={translate('po.form.supplier')}>{event.supplier_name ? `${event.supplier_code ?? ''} ${event.supplier_name}` : '—'}</Field>
          <Field label={translate('gr.detail.field.receive_date')}>{event.receive_date ?? '—'}</Field>
          <Field label={translate('gr.detail.field.invoice_no')}>{event.invoice_no || '—'}</Field>
          <Field label={translate('gr.detail.field.do_no')}>{event.delivery_order_no || '—'}</Field>
          <Field label={translate('gr.detail.field.invoice_date')}>{event.invoice_date || '—'}</Field>
          <Field label={translate('gr.detail.field.checked_by')}>{event.checked_by || '—'}</Field>
          <Field label={translate('shell.role.approver')}>{event.approved_by_name || event.approved_by || '—'}</Field>
          <Field label={translate('gr.detail.field.approved_at')}>{fmt(event.approved_at)}</Field>
          <Field label={translate('gr.detail.field.released_at')}>{fmt(event.released_at)}</Field>
          <Field label={translate('gr.detail.field.exception_count')}>{typeof event.exception_count === 'number' ? event.exception_count : (event.exceptions?.length ?? 0)}</Field>
          <Field label={translate('common.remark')}>{event.note || '—'}</Field>
        </dl>
        <p className="mt-2 text-[11px] text-slate-400">
          {translate('gr.detail.doc_rule')}
        </p>
      </section>

      <section className="mb-4">
        <h2 className="mb-2 text-sm font-semibold text-slate-700">{translate('gr.detail.lines_title', { count: event.lines?.length ?? 0 })}</h2>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left">#</th>
                <th className="px-3 py-2 text-left">{translate('po.form.col.item_code')}</th>
                <th className="px-3 py-2 text-left">{translate('po.form.col.description')}</th>
                <th className="px-3 py-2 text-left">{translate('po.form.uom')}</th>
                <th className="px-3 py-2 text-right">{translate('common.ordered')}</th>
                <th className="px-3 py-2 text-right">{translate('common.accepted')}</th>
                <th className="px-3 py-2 text-right">{translate('common.col.price')}</th>
                <th className="px-3 py-2 text-left">{translate('gr.detail.col.source_qty')}</th>
                <th className="px-3 py-2 text-right">{translate('gr.detail.col.print_qty')}</th>
                <th className="px-3 py-2 text-left">{translate('common.remark')}</th>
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
                      ? translate('gr.detail.extra_no_source')
                      : (l.sources ?? l.source_allocations ?? []).map((a) => (
                          <div key={`${a.po_header_id}:${a.po_line_id}`} className="text-[10px]">
                            {a.po_number || shortId(a.po_header_id)} × {a.accepted_qty}
                          </div>
                        ))}
                  </td>
                  <td className="px-3 py-2 text-right text-slate-600">
                    {l.print_barcode_qty && l.print_barcode_qty > 0 ? l.print_barcode_qty : '—'}
                  </td>
                  <td className="px-3 py-2 text-slate-500">{l.note || ''}</td>
                </tr>
              ))}
              {(event.lines ?? []).length === 0 && (
                <tr>
                  <td colSpan={10} className="px-3 py-6 text-center text-slate-400">{translate('gr.detail.lines_empty')}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mb-4">
        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
          {translate('gr.detail.tasks_title')}
        </h2>
        {tasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white py-6 text-center text-xs text-slate-400">
            {translate('gr.detail.tasks_empty')}
          </div>
        ) : (
          <ul className="space-y-1.5">
            {tasks.map((t) => {
              const tb = taskStatusBadge(t.status)
              return (
                <li key={t.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{tb.label}</span>
                  {t.irs_po_no && <span className="text-slate-600">{translate('gr.detail.task.irs_po', { po_no: t.irs_po_no })}</span>}
                  {t.irs_grn_no && <span className="text-slate-600">{translate('gr.detail.task.irs_grn', { grn_no: t.irs_grn_no })}</span>}
                  {t.status === 'verified' && t.verified_at && <span className="text-slate-500">{translate('gr.list.done_at', { at: fmt(t.verified_at) })}</span>}
                  {t.status === 'verified' && <PrintChips print={t.print_result?.report} detail />}
                  {t.last_error ? <span className="text-red-600">{t.last_error}</span> : null}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <PriceReviewSection tasks={tasks} lines={event.lines ?? []} />

      {canApproveNow && (
        <section className="mb-4 rounded-2xl border border-emerald-200 bg-white p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700">
            <ShieldCheck className="h-4 w-4 text-emerald-600" /> {translate('gr.detail.approval_title')}
          </h2>
          <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={allowExceptions}
              onChange={(e) => setAllowExceptions(e.target.checked)}
              className="h-4 w-4 accent-emerald-600"
            />
            {translate('gr.detail.allow_exceptions')}
          </label>
          <label className="mt-2 block text-xs font-medium text-slate-600">
            {translate('gr.detail.review_note')}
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
            {busy === 'approve' ? <Loader2 className="h-4 w-4 animate-spin" /> : null} {translate('item.btn.approve')}
          </button>
        </section>
      )}

      {canReleaseNow && (
        <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-700">{translate('gr.detail.release_title')}</h2>
          <p className="mt-1 text-xs text-slate-500">{translate('gr.detail.release_hint')}</p>
          <button
            type="button"
            onClick={() => void handleRelease()}
            disabled={busy !== ''}
            className="mt-3 inline-flex items-center gap-2 rounded-xl bg-slate-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
          >
            {busy === 'release' ? <Loader2 className="h-4 w-4 animate-spin" /> : null} {translate('gr.detail.btn.release')}
          </button>
        </section>
      )}

      {missingMappings.length > 0 && !redoLock && (
        <section className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <h2 className="text-sm font-semibold text-emerald-800">{translate('gr.detail.queued_title')}</h2>
          <p className="mt-1 text-xs text-emerald-700">{translate('gr.detail.queued_hint')}</p>
        </section>
      )}

      {missingMappings.length > 0 && caps.canApprove && !redoLock && (
        <details className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
          <summary className="cursor-pointer text-xs font-semibold text-slate-500">{translate('gr.detail.mapping_title', { count: missingMappings.length })}</summary>
          <p className="mt-2 text-xs text-slate-500">
            {translate('gr.detail.mapping_hint')}
          </p>
          <div className="mt-2 space-y-3">
            {missingMappings.map((poId) => {
              const draft = mappingDrafts[poId] ?? EMPTY_MAPPING
              const ready = draft.irsPoNo.trim() && draft.evidenceRef.trim() && draft.method.trim() && draft.confirmed
              return (
                <div key={poId} className="rounded-xl border border-slate-200 p-3">
                  <div className="mt-0 text-[11px] text-slate-400">{translate('po.noun')}</div>
                  <div className="mt-2 grid gap-2 md:grid-cols-3">
                    <label className="block text-[11px] text-slate-500">
                      {translate('gr.detail.mapping.irs_po')}
                      <input
                        value={draft.irsPoNo}
                        onChange={(e) => patchMapping(poId, { irsPoNo: e.target.value })}
                        placeholder={translate('gr.detail.mapping.irs_po_placeholder')}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-emerald-500"
                      />
                    </label>
                    <label className="block text-[11px] text-slate-500">
                      {translate('gr.detail.mapping.evidence')}
                      <input
                        value={draft.evidenceRef}
                        onChange={(e) => patchMapping(poId, { evidenceRef: e.target.value })}
                        placeholder={translate('gr.detail.mapping.evidence_placeholder')}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-emerald-500"
                      />
                    </label>
                    <label className="block text-[11px] text-slate-500">
                      {translate('gr.detail.mapping.method')}
                      <input
                        value={draft.method}
                        onChange={(e) => patchMapping(poId, { method: e.target.value })}
                        placeholder={translate('gr.detail.mapping.method_placeholder')}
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
                      {translate('gr.detail.mapping.confirm')}
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleSaveMapping(poId)}
                      disabled={mappingBusy !== '' || !ready}
                      className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
                    >
                      {mappingBusy === poId ? translate('gr.detail.btn.saving') : translate('gr.detail.btn.save_mapping')}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </details>
      )}

      {canEditNow && (
        <Link
          to={`/tj-po-system/receipts/${event.id}/edit`}
          className="inline-block rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          {translate('gr.detail.btn.edit_draft')}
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
