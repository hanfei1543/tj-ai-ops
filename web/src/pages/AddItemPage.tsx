// 新增货品记录（只读）。新增只能从开采购单页面的弹窗做；这里只看状态、取消没用过的预留。
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { t } from '@/i18n'
import { cancelItemRequest, itemErrorText, listNewItemRequests } from '@/lib/itemRequestApi'
import { IS_PREVIEW_SCHEMA } from '@/lib/supabaseClient'
import type { NewItemRequest } from '@/types/tjPo'

const STATUS_CLS: Record<NewItemRequest['status'], string> = {
  reserved: 'bg-amber-100 text-amber-700',
  created: 'bg-emerald-100 text-emerald-700',
  needs_review: 'bg-red-100 text-red-700',
  cancelled: 'bg-slate-200 text-slate-600',
}

function localTime(iso: string | undefined): string {
  const d = new Date(iso ?? '')
  if (Number.isNaN(d.getTime())) return ''
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export default function AddItemPage() {
  const navigate = useNavigate()
  const [items, setItems] = useState<NewItemRequest[]>([])
  const [loading, setLoading] = useState(IS_PREVIEW_SCHEMA)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      setItems(await listNewItemRequests())
    } catch (e) {
      setError(itemErrorText(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (IS_PREVIEW_SCHEMA) void load()
  }, [load])

  async function cancel(r: NewItemRequest) {
    if (!window.confirm(t('newitem.list.cancel_confirm', { code: r.item_code }))) return
    setBusyId(r.id)
    setError('')
    try {
      await cancelItemRequest(r.id)
    } catch (e) {
      setError(itemErrorText(e))
    }
    await load()
    setBusyId('')
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 md:px-8">
      <div className="mx-auto max-w-3xl">
        <button type="button" onClick={() => navigate('/tj-po-system')} className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-800">
          <ArrowLeft className="h-4 w-4" /> {t('shell.nav.back_to_po')}
        </button>
        <h1 className="text-2xl font-bold text-slate-900">{t('newitem.list.title')}</h1>
        <p className="mt-1 mb-4 text-sm text-slate-500">{t('newitem.list.desc')}</p>

        {!IS_PREVIEW_SCHEMA && <p className="text-sm text-amber-700">{t('newitem.list.preview_only')}</p>}
        {error && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

        {loading ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> {t('common.loading')}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center text-slate-500">
            {t('newitem.list.empty')}
          </div>
        ) : (
          <ul className="space-y-2">
            {items.map((r) => (
              <li key={r.id} className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="break-words text-sm font-semibold text-slate-900">{r.description}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm text-slate-700">{r.item_code}</span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLS[r.status] ?? ''}`}>
                        {t(`newitem.status.${r.status}`)}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      {t('newitem.list.po', { po: r.po_ids?.join(', ') || '—' })} · {t('newitem.list.created_at', { time: localTime(r.created_at) })}
                    </div>
                  </div>
                  {r.status === 'reserved' && !r.po_ids?.length && (
                    <button type="button" disabled={!!busyId} onClick={() => void cancel(r)} className="shrink-0 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50">
                      {busyId === r.id ? <Loader2 className="h-4 w-4 animate-spin" /> : t('common.cancel')}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
