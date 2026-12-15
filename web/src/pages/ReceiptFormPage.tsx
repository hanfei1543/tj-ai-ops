import { t } from '@/i18n'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, CheckCircle2, Loader2, Save, Send } from 'lucide-react'
import { getPo } from '@/lib/tjPoApi'
import { approveReceipt, getReceipt, listReceipts, releaseReceipt, saveReceipt, submitReceipt } from '@/lib/tjGrApi'
import { GrApiError } from '@/lib/grRpc'
import {
  addDecimalStrings,
  buildReceiptSavePayload,
  compareDecimalStrings,
  createReceiptDraftSession,
  documentNumbersPresent,
  isReceivablePoStatus,
  receiptRedoLock,
  receiptStatusBadge,
  validateReceiptForm,
} from '@/lib/core/gr-form.js'
import {
  assertOriginalSourcePoIds,
  buildReceiptAllocations,
  sumAllocationQty,
} from '@/lib/core/po-input.js'
import type { GrCapabilities, GrFormHeader, GrFormLine, ReceiptDraftSession } from '@/lib/core/gr-form.js'
import type { GrIdentity } from '@/lib/grAuth'
import type { PoWithLines } from '@/types/tjPo'
import type { GrReceiptEvent } from '@/types/tjGr'

function newUuid(): string {
  return crypto.randomUUID()
}

function emptyHeader(checkedBy: string): GrFormHeader {
  return {
    invoice_no: '',
    delivery_order_no: '',
    receive_date: '',
    invoice_date: null,
    checked_by: checkedBy,
    note: '',
  }
}

/**
 * 从 PO 行生成收货行。
 * defaultAccepted=false（该 PO 已有历史收货 = 非首批）时不预填满额：
 * 实收必须由人按本批实际情况填写，避免「第二次默认全收」。
 */
function linesFromPo(po: PoWithLines, { defaultAccepted }: { defaultAccepted: boolean }): GrFormLine[] {
  return po.lines.map((l, i) => {
    const ordered = String(l.original_qty ?? l.qty ?? '')
    const allocations = buildReceiptAllocations(po, l, { defaultAccepted })
    const accepted = defaultAccepted
      ? allocations.length > 0
        ? sumAllocationQty(allocations)
        : ordered
      : ''
    return {
      id: newUuid(),
      line_no: l.line_no ?? i + 1,
      item_code: l.item_code,
      description: l.description,
      uom: l.uom ?? null,
      unit_price: String(l.unit_price ?? ''),
      ordered_qty: ordered,
      accepted_qty: accepted,
      note: l.note ?? '',
      print_barcode_qty: '',
      source_allocations: allocations,
    }
  })
}

function draftStorage(): Storage {
  try {
    return window.sessionStorage
  } catch {
    throw new Error(t('gr.form.err.session_storage'))
  }
}

/**
 * 保存遇到「会话已有草稿/版本冲突」时，读取服务端真实草稿并恢复会话身份；
 * 恢复不了就保持原错误（不本地猜测 id/revision）。
 */
async function recoverDraft(
  session: ReceiptDraftSession,
  err: unknown,
): Promise<GrReceiptEvent | null> {
  if (!(err instanceof GrApiError)) return null
  const detail = (err.detail ?? null) as Record<string, unknown> | null
  const candidate = [detail?.receipt_id, detail?.draft_id, detail?.id].find(
    (v): v is string => typeof v === 'string' && v !== '',
  )
  if (candidate) {
    const ev = await getReceipt(candidate).catch(() => null)
    if (ev && (ev.status === 'draft' || ev.status === 'needs_review')) return ev
  }
  if (err.code === 'GR_REVISION_CONFLICT' || err.code === 'GR_IDEMPOTENCY_CONFLICT') {
    const ev = await getReceipt(session.receiptId).catch(() => null)
    if (ev && ev.status === 'draft') return ev
  }
  return null
}

export default function ReceiptFormPage({ identity, caps }: { identity: GrIdentity; caps: GrCapabilities }) {
  const { receiptId: receiptIdParam } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()

  const requestedPoIds = useMemo(
    () => (params.get('po_ids') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    [params],
  )

  const [targets, setTargets] = useState<PoWithLines[]>([])
  const [header, setHeader] = useState<GrFormHeader>(emptyHeader(identity.displayName || identity.email))
  const [lines, setLines] = useState<GrFormLine[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState<'' | 'save' | 'submit'>('')
  const [event, setEvent] = useState<GrReceiptEvent | null>(null)
  const [, setRevision] = useState(0)
  const [allowExceptions, setAllowExceptions] = useState(false)
  const [reviewNote, setReviewNote] = useState('')
  // 非首批（该 PO 已有历史收货）：不预填满额，提示按本次实收确认
  const [secondBatchPoIds, setSecondBatchPoIds] = useState<string[]>([])

  const sessionRef = useRef<ReceiptDraftSession | null>(null)
  const [sessionReady, setSessionReady] = useState(false)

  const checkedBy = identity.displayName || identity.email
  const targetPoIds = targets.map((p) => p.id)

  // 载入：编辑模式从 DB 恢复事件；新建模式从 PO 读取（冻结字段只读，不重写）
  useEffect(() => {
    let mounted = true
    async function load() {
      setLoading(true)
      setError('')
      try {
        if (receiptIdParam) {
          const ev = await getReceipt(receiptIdParam)
          if (!mounted) return
          setEvent(ev)
          setRevision(ev.revision ?? 0)
          setHeader({
            invoice_no: ev.invoice_no ?? '',
            delivery_order_no: ev.delivery_order_no ?? '',
            receive_date: ev.receive_date ?? '',
            invoice_date: ev.invoice_date ?? null,
            checked_by: ev.checked_by || checkedBy,
            note: ev.note ?? '',
          })
          const evLines: GrFormLine[] = (ev.lines ?? []).map((l, i) => ({
            id: l.id,
            line_no: l.line_no ?? i + 1,
            item_code: l.item_code,
            description: l.description,
            uom: l.uom ?? null,
            unit_price: String(l.unit_price ?? ''),
            ordered_qty: String(l.ordered_qty ?? ''),
            accepted_qty: String(l.accepted_qty ?? ''),
            note: l.note ?? '',
            // 没填 / 旧数据 = 0 = 不打印：输入框留空，不显示 0
            print_barcode_qty: l.print_barcode_qty ? String(l.print_barcode_qty) : '',
            // 合同：输出字段是 sources（输入才叫 source_allocations）
            source_allocations: l.sources ?? l.source_allocations ?? [],
          }))
          setLines(evLines)
          const poIds = ev.po_ids ?? []
          const headers: PoWithLines[] = []
          for (const id of poIds) {
            const po = await getPo(id)
            headers.push(po)
          }
          if (mounted) setTargets(headers)
        } else {
          if (requestedPoIds.length === 0) throw new Error(t('gr.form.err.no_po'))
          const headers: PoWithLines[] = []
          for (const id of requestedPoIds) headers.push(await getPo(id))
          const bad = headers.filter((p) => !isReceivablePoStatus(p.status))
          if (bad.length > 0) {
            throw new Error(
              t('gr.form.err.po_status', { po_list: bad.map((p) => `${p.po_id}（${p.status}）`).join('、') }),
            )
          }

          // 已有历史收货判定：按 PO 自身 + 合并单来源原始 PO 查询服务端事件（不猜本地缓存）。
          // 查询失败按「已有收货」处理：宁可不预填，也不默认全收。
          const queryIds = new Set<string>()
          for (const po of headers) {
            queryIds.add(po.id)
            for (const l of po.lines ?? []) {
              for (const r of l.source_refs ?? []) if (r.po_id) queryIds.add(r.po_id)
            }
          }
          const priorIds = new Set<string>()
          await Promise.all(
            Array.from(queryIds).map(async (id) => {
              try {
                const evs = await listReceipts({ po_id: id })
                if (evs.length > 0) priorIds.add(id)
              } catch {
                priorIds.add(id)
              }
            }),
          )
          const secondBatch = headers
            .filter((po) => {
              if (priorIds.has(po.id)) return true
              return (po.lines ?? []).some((l) =>
                (l.source_refs ?? []).some((r) => !!r.po_id && priorIds.has(r.po_id)),
              )
            })
            .map((po) => po.id)

          if (!mounted) return
          setSecondBatchPoIds(secondBatch)
          setTargets(headers)
          setLines(
            headers.flatMap((p) =>
              linesFromPo(p, { defaultAccepted: !secondBatch.includes(p.id) }),
            ),
          )
        }
      } catch (e) {
        if (mounted) setError(e instanceof Error ? e.message : t('gr.form.err.load'))
      } finally {
        if (mounted) setLoading(false)
      }
    }
    void load()
    return () => {
      mounted = false
    }
  }, [receiptIdParam, requestedPoIds, checkedBy])

  // 草稿身份：按 selectedPO 集合持久（初次保存前就落 sessionStorage）；只初始化一次
  const sessionInitRef = useRef('')
  useEffect(() => {
    if (loading || error) return
    const initKey = receiptIdParam
      ? `edit:${receiptIdParam}:${event?.id ?? ''}:${targetPoIds.join(',')}`
      : targetPoIds.join(',')
    if (!initKey || sessionInitRef.current === initKey) return
    sessionInitRef.current = initKey
    if (receiptIdParam) {
      // 恢复既有草稿：沿用服务端 UUID/revision
      if (targetPoIds.length === 0) return
      sessionRef.current = createReceiptDraftSession({
        storage: draftStorage(),
        poIds: targetPoIds,
        seed: event ? { receipt_id: event.id, revision: event.revision } : null,
      })
    } else {
      if (targetPoIds.length === 0) return
      sessionRef.current = createReceiptDraftSession({ storage: draftStorage(), poIds: targetPoIds })
    }
    setRevision(sessionRef.current.revision)
    setSessionReady(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, error, receiptIdParam, targetPoIds.join(','), event?.id])

  const validation = validateReceiptForm({ header, lines, identity })
  // 已放行/已建任务/verified：不可重做（服务端同样会拒绝）
  const redoLock = receiptRedoLock(event)
  const editable =
    !event || ((event.status === 'draft' || event.status === 'needs_review') && !redoLock)
  const extraLines = lines.filter((l) => l.source_allocations.length === 0)

  function updateHeader(patch: Partial<GrFormHeader>) {
    setHeader((h) => ({ ...h, ...patch }))
  }

  function updateLine(id: string, patch: Partial<GrFormLine>) {
    setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  }

  function updateAccepted(line: GrFormLine, raw: string) {
    if (line.source_allocations.length <= 1) {
      updateLine(line.id, {
        accepted_qty: raw,
        source_allocations:
          line.source_allocations.length === 1
            ? [{ ...line.source_allocations[0], accepted_qty: raw }]
            : line.source_allocations,
      })
    } else {
      updateLine(line.id, { accepted_qty: raw })
    }
  }

  function updateAllocation(line: GrFormLine, index: number, raw: string) {
    const next = line.source_allocations.map((a, i) => (i === index ? { ...a, accepted_qty: raw } : a))
    let total = ''
    if (next.every((a) => a.accepted_qty.trim() !== '')) {
      try {
        total = addDecimalStrings(next.map((a) => a.accepted_qty))
      } catch {
        total = ''
      }
    }
    updateLine(line.id, { source_allocations: next, accepted_qty: total })
  }

  function currentPayload() {
    const session = sessionRef.current
    if (!session) throw new Error(t('gr.form.err.session_busy'))
    const payload = buildReceiptSavePayload({
      receiptId: session.receiptId,
      revision: session.revision,
      selectedPoIds: targetPoIds,
      header,
      lines,
    })
    // 合并单自身不能当来源：来源未知时拒绝保存，等人工指定原始 PO
    assertOriginalSourcePoIds(payload.po_ids, targets)
    return payload
  }

  /** 保存草稿；遇到会话已有草稿/版本冲突时从服务端恢复 id/revision 后重试一次 */
  const persistDraft = useCallback(
    async (session: ReceiptDraftSession): Promise<{ ev: GrReceiptEvent; restored: boolean }> => {
      try {
        return { ev: await saveReceipt(currentPayload()), restored: false }
      } catch (e) {
        const draft = await recoverDraft(session, e)
        if (!draft) throw e
        session.adoptDraft({ receipt_id: draft.id, revision: draft.revision })
        setRevision(session.revision)
        return { ev: await saveReceipt(currentPayload()), restored: true }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [header, lines, targetPoIds],
  )

  const saveDraft = useCallback(async (): Promise<GrReceiptEvent | null> => {
    const session = sessionRef.current
    if (!session) {
      setError(t('gr.form.err.session_missing'))
      return null
    }
    if (redoLock) {
      setError(redoLock.message)
      return null
    }
    const v = validateReceiptForm({ header, lines, identity })
    if (!v.ok) {
      setError(v.errors.slice(0, 5).map((e) => e.message).join('；'))
      return null
    }
    if (!session.begin('save')) return null
    setBusy('save')
    setError('')
    setNotice('')
    try {
      const { ev, restored } = await persistDraft(session)
      session.saveResult(ev)
      setRevision(session.revision)
      setEvent(ev)
      const prefix = restored ? t('gr.form.notice.restored') : ''
      setNotice(
        ev.review_required
          ? t('gr.form.notice.saved_review', { prefix: prefix })
          : t('gr.form.notice.saved', { prefix: prefix }),
      )
      return ev
    } catch (e) {
      setError(e instanceof Error ? e.message : t('gr.form.err.save'))
      return null
    } finally {
      session.end()
      setBusy('')
    }
  }, [header, lines, identity, redoLock, persistDraft]) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSubmit(release: boolean) {
    const session = sessionRef.current
    if (!session) return
    if (redoLock) {
      setError(redoLock.message)
      return
    }
    const v = validateReceiptForm({ header, lines, identity })
    if (!v.canSubmit) {
      setError(v.submit_blocked_reason || v.errors.map((e) => e.message).join('；'))
      return
    }
    if (release && !caps.canApprove) {
      setError(t('gr.form.err.no_approver_role'))
      return
    }
    if (release && !documentNumbersPresent(header)) {
      setError(
        t('gr.form.err.doc_before_release'),
      )
      return
    }
    if (v.requires_exception_approval && release && !allowExceptions) {
      setError(t('gr.form.err.exceptions_unchecked'))
      return
    }
    if (v.requires_exception_approval && release && !reviewNote.trim()) {
      setError(t('gr.form.err.review_note_required'))
      return
    }
    if (!session.begin('submit')) return
    setBusy('submit')
    setError('')
    setNotice('')
    try {
      const { ev: saved } = await persistDraft(session)
      session.saveResult(saved)
      setEvent(saved)

      const submitted = await submitReceipt({ id: session.receiptId, revision: session.revision })
      session.submitResult(submitted)
      setRevision(submitted.revision)
      setEvent(submitted)

      if (submitted.status === 'waiting_mapping') {
        throw new Error(t('gr.form.err.missing_irs_po'))
      }

      if (release) {
        if (submitted.review_required && !allowExceptions) {
          throw new Error(t('gr.form.err.recheck_exceptions'))
        }
        if (submitted.review_required && !reviewNote.trim()) {
          throw new Error(t('gr.form.err.review_note_before_submit'))
        }
        if (!documentNumbersPresent(header)) {
          throw new Error(t('gr.form.err.doc_before_submit'))
        }
        const approved = await approveReceipt({
          id: submitted.id,
          revision: submitted.revision,
          allow_exceptions: allowExceptions,
          review_note: reviewNote,
        })
        setEvent(approved)
        setRevision(approved.revision)

        // 提交后自动放行：缺 IRS 单号时服务端返回 waiting_mapping（不是错误）
        const released = await releaseReceipt({ id: approved.id })
        setEvent(released.event)
        setRevision(released.event.revision)
        if (released.missing_mappings.length > 0) {
          setNotice(
            t('gr.form.notice.released_partial', { count: released.missing_mappings.length }),
          )
        } else {
          setNotice(t('gr.form.notice.released'))
        }
      } else {
        setNotice(t('gr.form.notice.submitted'))
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t('gr.form.err.submit'))
    } finally {
      session.end()
      setBusy('')
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> {t('gr.form.loading_po')}
      </div>
    )
  }

  if (error && targets.length === 0) {
    return (
      <div className="mx-auto max-w-3xl">
        <Link to="/tj-po-system/receipts" className="text-sm text-slate-500 hover:underline">
          {t('gr.form.back_to_list')}
        </Link>
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      </div>
    )
  }

  const anySecondBatch = targets.some((p) => secondBatchPoIds.includes(p.id))

  return (
    <div>
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="mb-1 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> {t('common.back')}
          </button>
          <h1 className="text-2xl font-bold text-slate-900">{t('po.list.btn.register_receipt')}</h1>
          <p className="text-sm text-slate-500">
            {targets.length > 0 ? targets.map((p) => p.po_id).join(' + ') : t('gr.form.event_fallback')}
            {targets[0]?.po_type === 'combined' ? t('gr.form.combined_suffix') : ''}
          </p>
        </div>
      </header>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {redoLock && (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <div className="font-semibold">{t('gr.redo.title')}</div>
          <p className="mt-1 text-xs">{redoLock.message}</p>
        </div>
      )}
      {!editable && !redoLock && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {t('gr.form.not_editable', { status: receiptStatusBadge(event?.status).label })}
          <Link to={`/tj-po-system/receipts/${event?.id}`} className="ml-2 font-semibold underline">
            {t('gr.form.view_details')}
          </Link>
        </div>
      )}

      {/* 来源采购单 */}
      <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="text-xs font-medium text-slate-500">{t('gr.form.source_section')}</div>
        <ul className="mt-2 space-y-1 text-sm text-slate-700">
          {targets.map((p) => {
            const badge = receiptStatusBadge(p.status)
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-semibold">{p.po_id}</span>
                <span className="text-slate-500">{p.supplier_code} · {p.supplier_name}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs ${badge.cls}`}>{badge.label}</span>
                {p.po_type === 'combined' && (
                  <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs text-violet-700">{t('po.badge.merged')}</span>
                )}
                {secondBatchPoIds.includes(p.id) && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-700">
                    {t('gr.form.second_batch_badge')}
                  </span>
                )}
              </li>
            )
          })}
          {targets.length === 0 && <li className="text-slate-400">{t('gr.form.event_source_missing')}</li>}
        </ul>
        {anySecondBatch && (
          <p className="mt-2 text-xs text-amber-700">
            {t('gr.form.second_batch_hint')}
          </p>
        )}
      </section>

      {/* 收货资料：员工只填这些，可保存草稿。 */}
      <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="grid gap-3 md:grid-cols-3">
          <label className="block text-xs font-medium text-slate-600">
            {t('gr.form.invoice_no')}
            <input
              value={header.invoice_no}
              onChange={(e) => updateHeader({ invoice_no: e.target.value })}
              disabled={!editable}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
            />
          </label>
          <label className="block text-xs font-medium text-slate-600">
            {t('gr.form.do_no')}
            <input
              value={header.delivery_order_no}
              onChange={(e) => updateHeader({ delivery_order_no: e.target.value })}
              disabled={!editable}
              placeholder={t('combine.do_placeholder')}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
            />
          </label>
          <label className="block text-xs font-medium text-slate-600">
            {t('gr.form.receive_date')}
            <input
              type="date"
              value={header.receive_date}
              onChange={(e) => updateHeader({ receive_date: e.target.value })}
              disabled={!editable}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
            />
          </label>
          <label className="block text-xs font-medium text-slate-600">
            {t('gr.form.invoice_date')}
            <input
              type="date"
              value={header.invoice_date ?? ''}
              onChange={(e) => updateHeader({ invoice_date: e.target.value || null })}
              disabled={!editable}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
            />
          </label>
          <label className="block text-xs font-medium text-slate-600">
            {t('gr.form.checked_by')}
            <input
              value={header.checked_by}
              readOnly
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600"
            />
          </label>
          <label className="block text-xs font-medium text-slate-600">
            {t('gr.form.note')}
            <input
              value={header.note}
              onChange={(e) => updateHeader({ note: e.target.value })}
              disabled={!editable}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
            />
          </label>
        </div>
        <p className="mt-2 text-[11px] text-slate-400">
          {t('gr.form.doc_rule')}
        </p>
      </section>

      {/* 明细 */}
      <section className="mb-4">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-700">{t('gr.form.lines_title')}</h2>
          <span className="text-xs text-slate-400">{t('gr.form.lines_hint')}</span>
        </div>
        <div className="hidden grid-cols-[1.2fr_1.6fr_70px_90px_90px_1fr_1.2fr] gap-2 px-2 pb-1 text-xs text-slate-400 md:grid">
          <span>{t('po.form.col.item_code')}</span>
          <span>{t('po.form.col.description')}</span>
          <span>{t('gr.form.col.uom')}</span>
          <span className="text-right">{t('common.ordered')}</span>
          <span className="text-right">{t('common.accepted')}</span>
          <span className="text-right">{t('common.col.price')}</span>
          <span>{t('gr.form.col.diff_note')}</span>
        </div>
        <div className="space-y-2">
          {lines.map((l) => {
            const over = validateOver(l)
            return (
              <div key={l.id} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="grid grid-cols-2 gap-2 md:grid-cols-[1.2fr_1.6fr_70px_90px_90px_1fr_1.2fr] md:items-center">
                  <div className="font-mono text-sm text-slate-800">{l.item_code}</div>
                  <div className="truncate text-sm text-slate-600">{l.description}</div>
                  <div className="text-xs text-slate-500">{l.uom ?? ''}</div>
                  <div className="text-right text-sm text-slate-600">{l.ordered_qty}</div>
                  <div>
                    <input
                      value={l.accepted_qty}
                      onChange={(e) => updateAccepted(l, e.target.value)}
                      disabled={!editable || l.source_allocations.length > 1}
                      inputMode="decimal"
                      placeholder={editable ? t('gr.form.accepted_placeholder') : ''}
                      title={l.source_allocations.length > 1 ? t('gr.form.multi_source_title') : ''}
                      className={`w-full rounded-lg border px-2 py-1.5 text-right text-sm outline-none ${
                        over ? 'border-amber-300 bg-amber-50' : 'border-slate-300 focus:border-emerald-500'
                      } ${l.source_allocations.length > 1 ? 'bg-slate-50' : ''}`}
                    />
                  </div>
                  <div className="text-right text-sm text-slate-600">{l.unit_price}</div>
                  <input
                    value={l.note}
                    onChange={(e) => updateLine(l.id, { note: e.target.value })}
                    disabled={!editable}
                    placeholder={over > 0 ? t('gr.form.over_placeholder', { qty: l.accepted_qty }) : t('gr.form.note_placeholder')}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-emerald-500"
                  />
                </div>

                {/* 打印 barcode 张数：与实收数量无关（收 2000 个可能只打 2 张）；空 = 不打印 */}
                <label className="mt-2 flex items-center justify-end gap-2 border-t border-slate-100 pt-2 text-xs text-slate-500">
                  <span>{t('gr.form.print_qty')}</span>
                  <input
                    value={l.print_barcode_qty ?? ''}
                    onChange={(e) => updateLine(l.id, { print_barcode_qty: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                    disabled={!editable}
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={4}
                    placeholder={editable ? t('gr.form.print_qty_placeholder') : ''}
                    aria-label={t('gr.form.print_qty')}
                    className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-right text-sm outline-none focus:border-emerald-500"
                  />
                </label>

                {/* 多来源行：逐条来源分配，合计必须等于实收 */}
                {l.source_allocations.length > 1 && (
                  <div className="mt-2 rounded-lg bg-slate-50 p-2">
                    <div className="mb-1 text-[11px] font-medium text-slate-500">{t('gr.form.allocation_title')}</div>
                    <div className="space-y-1">
                      {l.source_allocations.map((a, ai) => (
                        <div key={`${a.po_header_id}:${a.po_line_id}`} className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="min-w-0 flex-1 truncate font-mono" title={`${a.po_header_id} / ${a.po_line_id}`}>
                            {a.po_header_id.slice(0, 8)}… / {a.po_line_id.slice(0, 8)}…
                          </span>
                          <input
                            value={a.accepted_qty}
                            onChange={(e) => updateAllocation(l, ai, e.target.value)}
                            disabled={!editable}
                            inputMode="decimal"
                            placeholder={t('gr.form.allocation_placeholder')}
                            className="w-20 rounded border border-slate-300 px-2 py-1 text-right"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {l.source_allocations.length === 0 && (
                  <div className="mt-2 rounded-lg bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800">
                    {t('gr.form.extra_no_source')}
                  </div>
                )}
              </div>
            )
          })}
          {lines.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white py-8 text-center text-sm text-slate-500">
              {t('gr.form.no_lines')}
            </div>
          )}
        </div>
      </section>

      {validation.exceptions.length > 0 && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <div className="font-semibold">{t('gr.form.exceptions_title')}</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
            {validation.exceptions.map((x) => (
              <li key={`${x.code}-${x.line_no ?? ''}`}>{x.message}</li>
            ))}
          </ul>
        </div>
      )}

      {/* GR_EXTRA_ASSIGNMENT_REQUIRED：无来源的额外行不能放行。 */}
      {extraLines.length > 0 && (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          {t('gr.form.extra_lines_warn', { count: extraLines.length })}
        </div>
      )}

      {caps.canApprove && editable && (
        <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={allowExceptions}
              onChange={(e) => setAllowExceptions(e.target.checked)}
              className="h-4 w-4 accent-emerald-600"
            />
            {t('gr.form.allow_exceptions')}
          </label>
          <label className="mt-2 block text-xs font-medium text-slate-600">
            {t('gr.form.review_note')}
            <input
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
            />
          </label>
          <p className="mt-1 text-[11px] text-slate-400">{t('gr.form.approval_scope')}</p>
        </section>
      )}

      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:mx-0">
        <div className="text-xs text-slate-500">
          {validation.canSubmit ? t('gr.form.line_count', { count: lines.length }) : validation.submit_blocked_reason}
          {sessionReady ? '' : t('gr.form.draft_preparing')}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void saveDraft()}
            disabled={!editable || busy !== '' || !sessionReady}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {t('gr.form.btn.save_draft')}
          </button>
          {!caps.canApprove && (
            <button
              type="button"
              onClick={() => void handleSubmit(false)}
              disabled={!editable || busy !== '' || !validation.canSubmit || !sessionReady}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {busy === 'submit' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {t('gr.form.btn.submit')}
            </button>
          )}
          {caps.canApprove && (
            <>
              <button
                type="button"
                onClick={() => void handleSubmit(false)}
                disabled={!editable || busy !== '' || !validation.canSubmit || !sessionReady}
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
              >
                {t('gr.form.btn.submit_only')}
              </button>
              <button
                type="button"
                onClick={() => void handleSubmit(true)}
                disabled={!editable || busy !== '' || !validation.canSubmit || !sessionReady}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {busy === 'submit' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {t('gr.form.btn.submit_release')}
              </button>
            </>
          )}
        </div>
      </div>

      {event && (
        <p className="mt-3 text-xs text-slate-500">
          {t('gr.form.current_status')}{receiptStatusBadge(event.status).label}
          {' · '}
          <Link to={`/tj-po-system/receipts/${event.id}`} className="font-semibold text-emerald-700 hover:underline">
            {t('gr.form.view_event')}
          </Link>
        </p>
      )}
    </div>
  )
}

/** 超收判断只用 decimal 比较，不用 Number 计算数量差 */
function validateOver(line: GrFormLine): number {
  try {
    return compareDecimalStrings(line.accepted_qty, line.ordered_qty)
  } catch {
    return 0
  }
}
