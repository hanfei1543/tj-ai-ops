import { t } from '@/i18n'
import type { receiptRedoLock } from '@/lib/core/gr-form.js'

const STYLE = {
  done: { title: 'gr.redo.done_title', cls: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  processing: { title: 'gr.redo.processing_title', cls: 'border-blue-200 bg-blue-50 text-blue-800' },
  review: { title: 'gr.redo.title', cls: 'border-amber-300 bg-amber-50 text-amber-900' },
} as const

/** 收货单锁定提示：完成=绿、处理中=蓝、要人工核对=黄 */
export default function RedoLockNotice({ lock }: { lock: NonNullable<ReturnType<typeof receiptRedoLock>> }) {
  const s = STYLE[lock.tone]
  return (
    <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${s.cls}`}>
      <div className="font-semibold">{t(s.title)}</div>
      <p className="mt-1 text-xs">{lock.message}</p>
    </div>
  )
}
