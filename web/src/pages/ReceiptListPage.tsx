import { t } from '@/i18n'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react'
import { listReceipts } from '@/lib/tjGrApi'
import { receiptStatusBadge } from '@/lib/core/gr-form.js'
import { doneReceipts, printNeedsAttention } from '@/lib/core/print-result.js'
import PrintChips from '@/components/PrintChips'
import type { GrIdentity } from '@/lib/grAuth'
import type { GrCapabilities } from '@/lib/core/gr-form.js'
import type { GrReceiptEvent } from '@/types/tjGr'

function shortId(id: string): string {
  return id.length > 8 ? `${id.slice(0, 8)}…` : id
}

function fmt(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 收货事件列表：刷新/重开一律从 DB 读取（不依赖本地缓存） */
export default function ReceiptListPage({ caps }: { identity: GrIdentity; caps: GrCapabilities }) {
  const navigate = useNavigate()
  const [events, setEvents] = useState<GrReceiptEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'all' | 'done'>('all')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setEvents(await listReceipts())
    } catch (e) {
      setError(e instanceof Error ? e.message : t('gr.list.err.load'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const done = doneReceipts(events)
  const shown = tab === 'done' ? done : events

  return (
    <div>
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('gr.list.title')}</h1>
          <p className="text-sm text-slate-500">
            {t('gr.list.intro_1')}{caps.canApprove ? t('gr.list.intro_approver') : ''}
            {t('gr.list.intro_2')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} {t('common.refresh')}
        </button>
      </header>

      <div className="mb-4 flex flex-wrap gap-2" role="tablist">
        {(['all', 'done'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold ${tab === k ? 'bg-emerald-600 text-white' : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}
          >
            {t(`gr.list.tab.${k}`)} {k === 'done' ? done.length : events.length}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && events.length === 0 ? (
        <div className="flex items-center justify-center py-20 text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" /> {t('common.loading')}
        </div>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center text-slate-500">
          {t(tab === 'done' ? 'gr.list.empty_done' : 'gr.list.empty')}
        </div>
      ) : (
        <ul className="space-y-2">
          {shown.map((ev) => {
            const badge = receiptStatusBadge(ev.status)
            return (
              <li key={ev.id}>
                <button
                  type="button"
                  onClick={() => navigate(`/tj-po-system/receipts/${ev.id}`)}
                  className="flex w-full flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left hover:border-emerald-300"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {ev.supplier_name || t('gr.list.unknown_supplier')}
                        {ev.invoice_no ? ' ' + t('gr.list.invoice_suffix', { invoice_no: ev.invoice_no }) : ''}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge.cls}`}>{badge.label}</span>
                      {/* receipt_list 摘要只返回 warnings/exception_count；review_required 只在详情返回 */}
                      {Array.isArray(ev.warnings) && ev.warnings.length > 0 && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                          {t('gr.list.warning_count', { count: ev.warnings.length })}
                        </span>
                      )}
                      {typeof ev.exception_count === 'number' && ev.exception_count > 0 && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">
                          {t('gr.list.exception_count', { count: ev.exception_count })}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 truncate text-sm text-slate-700">
                      {((ev.po_numbers && ev.po_numbers.length > 0
                        ? ev.po_numbers
                        : (ev.po_ids ?? []).map(shortId)
                      ).join(' + ') || t('gr.list.no_po_number'))}
                      {ev.irs_grn_no ? ' ' + t('gr.list.grn', { grn_no: ev.irs_grn_no }) : ' ' + t('gr.list.grn_pending')}
                    </div>
                    {ev.robot?.irs_grn_no ? (
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        {ev.robot.irs_po_no ? <span>{t('gr.detail.task.irs_po', { po_no: ev.robot.irs_po_no })}</span> : null}
                        {ev.robot.verified_at ? <span>{t('gr.list.done_at', { at: fmt(ev.robot.verified_at) })}</span> : null}
                        <PrintChips print={ev.robot.print} />
                        {printNeedsAttention(ev.robot.print) ? <AlertTriangle className="h-4 w-4 text-amber-600" /> : null}
                      </div>
                    ) : null}
                    <div className="mt-0.5 text-xs text-slate-400">
                      {t('gr.list.receive_date', { receive_date: ev.receive_date ?? '—' })}
                      {ev.delivery_order_no ? ' ' + t('gr.list.do_suffix', { do_no: ev.delivery_order_no }) : ''}
                      {ev.invoice_no ? ' ' + t('gr.list.invoice_suffix', { invoice_no: ev.invoice_no }) : ''}
                      {ev.checked_by ? ' ' + t('gr.list.checked_by', { name: ev.checked_by }) : ''}
                      {ev.updated_at ? ` · ${fmt(ev.updated_at)}` : ''}
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-emerald-700">{t('gr.list.view_detail')}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
