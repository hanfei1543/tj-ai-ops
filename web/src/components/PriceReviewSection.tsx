import { getLang, t as translate } from '@/i18n'
import { ListChecks } from 'lucide-react'
import {
  MAX_SHOWN,
  attentionReason,
  buildPriceReviewView,
  summaryParts,
} from '@/lib/core/price-review.js'
import type { PriceChangeCard, PriceReviewView } from '@/lib/core/price-review.js'
import type { GrReceiptLine, GrTask } from '@/types/tjGr'

type Tr = (id: string, vars?: Record<string, string | number>) => string

function fmtTime(iso?: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function ItemTitle({ code, name }: { code: string; name: string }) {
  return (
    <div className="min-w-0">
      <span className="font-mono text-sm font-semibold text-slate-900">{code}</span>
      {name ? <span className="ml-2 break-words text-xs text-slate-600">{name}</span> : null}
    </div>
  )
}

function ChangeCard({ card, tr }: { card: PriceChangeCard; tr: Tr }) {
  const blank = tr('gr.price.empty_value')
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-3" data-item={card.itemNo}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <ItemTitle code={card.itemNo} name={card.name} />
        <div className="shrink-0 text-xs text-slate-600">
          {tr('gr.price.cost')}{' '}
          <span className="text-slate-500">{card.oldCost || blank}</span>
          <span className="mx-1 text-slate-400">→</span>
          <span className="text-sm font-bold text-emerald-700">{card.newCost || blank}</span>
        </div>
      </div>
      {card.colourPrice ? (
        <div className="mt-1 text-[11px] text-slate-400">
          {tr('gr.price.colour_price')} {card.colourPrice.old} → {card.colourPrice.new}
        </div>
      ) : null}
      {card.fields.length > 0 ? (
        <div className="mt-2 overflow-hidden rounded-lg border border-slate-100 text-xs">
          <div className="grid grid-cols-[6rem_1fr_1.25rem_1fr] bg-slate-50 px-2 py-1 text-[11px] text-slate-400">
            <span />
            <span>{tr('gr.price.col.old')}</span>
            <span />
            <span>{tr('gr.price.col.new')}</span>
          </div>
          {card.fields.map((f) => (
            <div
              key={f.key}
              data-changed={f.changed ? 'yes' : 'no'}
              className={`grid grid-cols-[6rem_1fr_1.25rem_1fr] items-center border-t border-slate-100 px-2 py-1 ${
                f.changed ? 'bg-amber-50' : ''
              }`}
            >
              <span className={f.changed ? 'font-medium text-slate-700' : 'text-slate-400'}>{f.label}</span>
              <span className={`break-all ${f.changed ? 'text-slate-500' : 'text-slate-400'}`}>{f.old || blank}</span>
              <span className="text-center text-slate-300">→</span>
              <span className={`break-all ${f.changed ? 'font-bold text-emerald-700' : 'text-slate-400'}`}>
                {f.new || blank}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </li>
  )
}

function ReviewBody({ view, tr, lang }: { view: PriceReviewView; tr: Tr; lang: 'zh' | 'en' }) {
  const parts = summaryParts(view)
  const sentence =
    parts.length === 0
      ? tr('gr.price.sum.empty')
      : parts.map((p) => tr(`gr.price.sum.${p.kind}`, { n: p.n })).join(tr('gr.price.sum.sep'))
  const shownChanges = view.changes.slice(0, MAX_SHOWN)
  const shownAttention = view.attention.slice(0, MAX_SHOWN)
  const shownRest = view.rest.slice(0, MAX_SHOWN)

  return (
    <div>
      <p className="text-base font-bold text-slate-900" data-role="summary">
        {sentence}
      </p>
      {view.reviewOnly ? (
        <p className="mt-1 rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800" data-role="note">
          {tr('gr.price.note')}
        </p>
      ) : (
        <p className="mt-1 text-xs text-slate-500" data-role="note">
          {tr('gr.price.note_other_mode', { mode: view.mode ?? '' })}
        </p>
      )}
      <p className="mt-1 text-[11px] text-slate-400">
        {tr('gr.price.meta', { time: fmtTime(view.generatedAt ?? view.updatedAt), rev: view.revision })}
      </p>

      {view.unreadable ? (
        <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {tr('gr.price.unreadable')}
        </p>
      ) : null}

      {view.changes.length > 0 ? (
        <div className="mt-4" data-group="change">
          <h3 className="text-sm font-semibold text-slate-800">{tr('gr.price.group.change', { n: view.counts.change })}</h3>
          <p className="mb-2 text-xs text-slate-500">{tr('gr.price.group.change_hint')}</p>
          <ul className="space-y-3">
            {shownChanges.map((c) => (
              <ChangeCard key={c.itemNo} card={c} tr={tr} />
            ))}
          </ul>
          {view.changes.length > shownChanges.length ? (
            <p className="mt-2 text-xs text-slate-400">{tr('gr.price.more', { n: view.changes.length - shownChanges.length })}</p>
          ) : null}
        </div>
      ) : null}

      {view.attention.length > 0 ? (
        <div className="mt-4" data-group="attention">
          <h3 className="text-sm font-semibold text-amber-800">{tr('gr.price.group.attention', { n: view.counts.attention })}</h3>
          <p className="mb-2 text-xs text-slate-500">{tr('gr.price.group.attention_hint')}</p>
          <ul className="space-y-2">
            {shownAttention.map((a, i) => (
              <li key={`${a.itemNo}-${i}`} className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2" data-item={a.itemNo}>
                <ItemTitle code={a.itemNo} name={a.name} />
                <div className="mt-0.5 text-xs text-amber-900">{attentionReason(a, lang, tr)}</div>
              </li>
            ))}
          </ul>
          {view.attention.length > shownAttention.length ? (
            <p className="mt-2 text-xs text-slate-400">{tr('gr.price.more', { n: view.attention.length - shownAttention.length })}</p>
          ) : null}
        </div>
      ) : null}

      {view.counts.rest > 0 ? (
        <details className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2" data-group="rest">
          <summary className="cursor-pointer text-sm font-semibold text-slate-600">
            {tr('gr.price.group.rest', { n: view.counts.rest })}
          </summary>
          {view.restListed ? (
            <ul className="mt-2 space-y-1">
              {shownRest.map((r) => (
                <li key={r.itemNo} className="text-xs" data-item={r.itemNo}>
                  <ItemTitle code={r.itemNo} name={r.name} />
                </li>
              ))}
              {view.rest.length > shownRest.length ? (
                <li className="text-xs text-slate-400">{tr('gr.price.more', { n: view.rest.length - shownRest.length })}</li>
              ) : null}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-slate-500">{tr('gr.price.rest.count_only', { n: view.counts.rest })}</p>
          )}
        </details>
      ) : null}
    </div>
  )
}

/**
 * 收货详情页的「改价核对」区块：有数据才显示（没有任何任务带清单就什么也不渲染）。
 * 数据来自 receipt_get 里每个任务的 price_review（机器人经 task_post_report 回传），这里只展示、不计算。
 */
export default function PriceReviewSection({
  tasks,
  lines,
  tr = translate as Tr,
  lang = getLang() as 'zh' | 'en',
}: {
  tasks: GrTask[]
  lines: GrReceiptLine[]
  tr?: Tr
  lang?: 'zh' | 'en'
}) {
  const views = (Array.isArray(tasks) ? tasks : [])
    .map((task) => ({ task, view: buildPriceReviewView(task?.price_review, lines) }))
    .filter((x): x is { task: GrTask; view: PriceReviewView } => x.view !== null)
  if (views.length === 0) return null

  return (
    <section className="mb-4 rounded-2xl border border-indigo-200 bg-white p-4" data-section="price-review">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
        <ListChecks className="h-4 w-4 text-indigo-600" /> {tr('gr.price.title')}
      </h2>
      <div className="space-y-6">
        {views.map(({ task, view }) => (
          <div key={task.id}>
            {views.length > 1 && task.irs_po_no ? (
              <div className="mb-1 text-[11px] text-slate-400">{tr('gr.detail.task.irs_po', { po_no: task.irs_po_no })}</div>
            ) : null}
            <ReviewBody view={view} tr={tr} lang={lang} />
          </div>
        ))}
      </div>
    </section>
  )
}
