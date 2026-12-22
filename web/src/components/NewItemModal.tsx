// 「找不到货？新增货品」弹窗：店员填 6 样，其余自动算（只读）；提交后服务端预留货号。
import { useEffect, useRef, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { t } from '@/i18n'
import { buildItemName, plainQuotes, previewPrices, TAG_PATTERN } from '@/lib/core/new-item.js'
import { findSimilarItems, getExistingItem, getItemMeta, itemErrorText, saveItemRequest } from '@/lib/itemRequestApi'
import { GrApiError } from '@/lib/grRpc'
import type { Item, ItemMeta, NewItemRequest, Supplier } from '@/types/tjPo'

const inputCls =
  'w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100'

export default function NewItemModal({
  supplier,
  initialName,
  onClose,
  onCreated,
  onUseExisting,
}: {
  supplier: Supplier
  initialName: string
  onClose: () => void
  onCreated: (req: NewItemRequest) => void
  onUseExisting: (item: Item) => void
}) {
  // 一次打开一个 request_id：双击/断网重试不会预留两个货号
  const requestId = useRef(crypto.randomUUID())
  const busy = useRef(false)
  const [meta, setMeta] = useState<ItemMeta | null>(null)
  const [name, setName] = useState(initialName)
  const [dept, setDept] = useState('')
  const [category, setCategory] = useState('')
  const [uom, setUom] = useState('UNIT')
  const [cost, setCost] = useState('')
  const [sp1, setSp1] = useState('')
  const [newTag, setNewTag] = useState('')
  const [allowBelow, setAllowBelow] = useState(false)
  const [similar, setSimilar] = useState<Item[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [duplicateCode, setDuplicateCode] = useState('')

  useEffect(() => {
    let alive = true
    getItemMeta()
      .then((m) => alive && setMeta(m))
      .catch((e) => alive && setError(itemErrorText(e)))
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    let alive = true
    const timer = setTimeout(() => {
      findSimilarItems(name)
        .then((r) => alive && setSimilar(r))
        .catch(() => alive && setSimilar([]))
    }, 350)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [name])

  const knownTag = meta?.supplier_tags[supplier.code]
  const tag = knownTag ?? newTag.trim().toUpperCase()
  const full = buildItemName(name, tag)
  const price = previewPrices(cost, sp1)

  const departments = [...new Map((meta?.categories ?? []).map((c) => [c.dept_code, c.dept_name])).entries()]
  const subCategories = (meta?.categories ?? []).filter((c) => c.dept_code === dept)
  const uoms = meta ? (meta.uoms.includes('UNIT') ? meta.uoms : ['UNIT', ...meta.uoms]) : ['UNIT']

  function problem(): string {
    if (full.error === 'empty') return t('newitem.err.field.name')
    if (full.error === 'ascii') return t('newitem.err.ascii')
    if (full.error === 'long') return t('newitem.err.name_long', { length: full.description.length })
    if (!category) return t('newitem.err.field.category')
    if (price.min === null) return t('newitem.err.field.cost')
    if (price.sp === null) return t('newitem.err.field.sp1')
    if (!knownTag && tag && !TAG_PATTERN.test(tag)) return t('newitem.err.field.supplier_tag')
    if (price.belowCost && !allowBelow) return t('newitem.err.below_cost')
    return ''
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy.current || !meta) return
    setDuplicateCode('')
    const bad = problem()
    setError(bad)
    if (bad) return
    busy.current = true
    setSaving(true)
    try {
      const req = await saveItemRequest({
        request_id: requestId.current,
        category,
        name: plainQuotes(name),
        uom,
        cost: cost.trim(),
        sp1: sp1.trim(),
        supplier_code: supplier.code,
        ...(!knownTag && tag ? { supplier_tag: tag } : {}),
        ...(price.belowCost && allowBelow ? { allow_below_cost: true } : {}),
      })
      onCreated(req)
    } catch (err) {
      setError(itemErrorText(err))
      if (err instanceof GrApiError && err.code === 'GR_ITEM_DUPLICATE') {
        setDuplicateCode(String((err.detail as { item_code?: string } | null)?.item_code ?? ''))
      }
      busy.current = false
      setSaving(false)
    }
  }

  async function useDuplicate() {
    try {
      const item = await getExistingItem(duplicateCode)
      if (item) onUseExisting(item)
      else setError(t('newitem.err.not_found', { code: duplicateCode }))
    } catch (e) {
      setError(itemErrorText(e))
    }
  }

  const auto: [string, string | null][] = [
    [t('newitem.auto.code'), t('newitem.auto.code_later')],
    [`COLOUR${price.colourPrice ? ` (${price.colourPrice})` : ''}`, price.colour],
    ['List Price', price.list],
    ['SP2 / SP3', price.sp],
    ['INV Price 1', price.inv1],
    ['INV Price 2', price.sp],
    ['Min. Price', price.min],
  ]

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/40 p-2 sm:p-6" role="dialog" aria-modal="true">
      <form onSubmit={submit} noValidate className="mx-auto w-full max-w-2xl rounded-2xl bg-white p-4 shadow-xl sm:p-6">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900">{t('newitem.title')}</h2>
            <p className="break-words text-sm text-slate-500">
              {t('newitem.vendor', { name: `${supplier.code} ${supplier.name}` })}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label={t('common.cancel')} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label={t('newitem.field.name')} wide>
            <input value={name} autoFocus onChange={(e) => setName(e.target.value)} autoCapitalize="characters" autoComplete="off" spellCheck={false} className={`${inputCls} uppercase`} />
            {full.description && (
              <p className={`mt-1 break-words text-xs ${full.error ? 'text-red-600' : 'text-slate-500'}`}>
                {t('newitem.full_name', { name: full.description, length: full.description.length })}
              </p>
            )}
          </Field>

          {similar.length > 0 && (
            <div className="col-span-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
              <p className="mb-1 text-sm font-semibold text-amber-800">{t('newitem.similar')}</p>
              <ul className="max-h-48 overflow-y-auto">
                {similar.map((it) => (
                  <li key={it.code}>
                    <button type="button" onClick={() => onUseExisting(it)} disabled={saving} className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-amber-100">
                      <span className="block break-words text-sm text-slate-800">{it.description}</span>
                      <span className="text-xs text-slate-500">
                        {it.code} · {it.uom ?? ''} {it.isNew && <NewTag />}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <Field label={t('newitem.field.dept')}>
            <select value={dept} onChange={(e) => { setDept(e.target.value); setCategory('') }} className={inputCls}>
              <option value="">{t('newitem.choose')}</option>
              {departments.map(([code, label]) => (
                <option key={code} value={code}>{code} {label}</option>
              ))}
            </select>
          </Field>
          <Field label={t('newitem.field.category')}>
            <select value={category} disabled={!dept} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
              <option value="">{t('newitem.choose')}</option>
              {subCategories.map((c) => (
                <option key={c.code} value={c.code}>{c.name} ({c.code})</option>
              ))}
            </select>
          </Field>
          <Field label={t('po.form.uom')}>
            <select value={uom} onChange={(e) => setUom(e.target.value)} className={inputCls}>
              {uoms.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </Field>
          <Field label={t('newitem.field.cost')}>
            <input value={cost} onChange={(e) => { setCost(e.target.value); setAllowBelow(false) }} inputMode="decimal" className={inputCls} />
          </Field>
          <Field label={t('newitem.field.sp1')}>
            <input value={sp1} onChange={(e) => { setSp1(e.target.value); setAllowBelow(false) }} inputMode="decimal" className={inputCls} />
          </Field>
          {meta && !knownTag && (
            <Field label={t('newitem.field.tag')}>
              <input value={newTag} onChange={(e) => setNewTag(e.target.value)} maxLength={12} autoCapitalize="characters" autoComplete="off" className={`${inputCls} uppercase`} />
              <p className="mt-1 text-xs text-slate-500">{t('newitem.tag_hint')}</p>
            </Field>
          )}
        </div>

        {price.belowCost && (
          <label className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-700">
            <input type="checkbox" checked={allowBelow} onChange={(e) => setAllowBelow(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-red-600" />
            {t('newitem.below_cost_confirm')}
          </label>
        )}

        <p className="mt-4 mb-2 text-sm font-semibold text-slate-600">{t('newitem.auto.title')}</p>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {auto.map(([label, value]) => (
            <div key={label} className="min-w-0 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2.5 py-1.5">
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="break-words text-sm text-slate-700">{value ?? '—'}</dd>
            </div>
          ))}
        </dl>

        {error && (
          <div role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
            {error}
            {duplicateCode && (
              <button type="button" onClick={() => void useDuplicate()} className="ml-2 font-semibold underline">
                {t('newitem.use_existing')}
              </button>
            )}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <p className="mr-auto text-xs text-slate-500">{t('newitem.robot_hint')}</p>
          <button type="button" onClick={onClose} disabled={saving} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600">
            {t('common.cancel')}
          </button>
          <button type="submit" disabled={saving || !meta} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
            {(saving || !meta) && <Loader2 className="h-4 w-4 animate-spin" />}
            {t('newitem.submit')}
          </button>
        </div>
      </form>
    </div>
  )
}

export function NewTag() {
  return (
    <span className="ml-1 inline-block whitespace-nowrap rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-700">
      {t('newitem.badge')}
    </span>
  )
}

function Field({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={`block min-w-0 ${wide ? 'col-span-2' : ''}`}>
      <span className="mb-1 block text-xs font-medium text-slate-600">{label}</span>
      {children}
    </label>
  )
}
