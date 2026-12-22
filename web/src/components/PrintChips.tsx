import { t } from '@/i18n'
import { printItems } from '@/lib/core/print-result.js'
import type { GrPrint } from '@/types/tjGr'

const CLS: Record<string, string> = {
  printed: 'bg-emerald-100 text-emerald-700',
  sent: 'bg-sky-100 text-sky-700',
  unsure: 'bg-amber-100 text-amber-800',
  failed: 'bg-red-100 text-red-700',
}

/** 收货单 / barcode 打印结果小标签；没有回传过就显示「没有打印记录」 */
export default function PrintChips({ print, detail = false }: { print?: GrPrint | null; detail?: boolean }) {
  const items = printItems(print)
  if (items.length === 0) return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">{t('gr.print.no_record')}</span>
  return (
    <>
      {items.map((x) => {
        const n = x.pages ?? x.wanted
        return (
          <span key={x.kind} className="inline-flex flex-wrap items-center gap-1">
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${CLS[x.state]}`}>
              {t(`gr.print.kind.${x.kind}`)}{t(`gr.print.state.${x.state}`)}
              {n ? ` ${t(x.kind === 'grn' ? 'gr.print.pages' : 'gr.print.labels', { n })}` : ''}
            </span>
            {detail && x.printer ? <span className="text-xs text-slate-400">{x.printer}</span> : null}
            {detail && (x.state === 'failed' || x.state === 'unsure') ? (
              <span className="text-xs text-slate-500">{t(`gr.print.hint.${x.state}`)}{x.reason ? `（${x.reason}）` : ''}</span>
            ) : null}
          </span>
        )
      })}
    </>
  )
}
