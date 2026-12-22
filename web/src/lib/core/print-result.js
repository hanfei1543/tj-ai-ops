// 打印结果（print_result）的纯函数：把机器人回传的内容整理成界面要显示的小标签。
// 宽松解析、绝不抛错；认不出的状态不显示，不猜。
// 形状见 scripts/windows/gr-worker/post-gr-hook.mjs 的 buildPrintReport。

const KNOWN = new Set(['printed', 'sent', 'unsure', 'failed'])
const count = (v) => (Number.isInteger(v) && v > 0 ? v : null)

/**
 * @param {unknown} print { grn:{state,pages,printer,reason}, barcode:{state,pages,wanted,...} }
 * @returns {{ kind:'grn'|'barcode', state:string, pages:number|null, wanted:number|null, printer:string, reason:string }[]}
 */
export function printItems(print) {
  if (!print || typeof print !== 'object') return []
  const out = []
  for (const kind of ['grn', 'barcode']) {
    const x = print[kind]
    if (!x || typeof x !== 'object' || !KNOWN.has(x.state)) continue
    out.push({
      kind,
      state: x.state,
      pages: count(x.pages),
      wanted: count(x.wanted),
      printer: typeof x.printer === 'string' ? x.printer : '',
      reason: typeof x.reason === 'string' ? x.reason : '',
    })
  }
  return out
}

/** 要人去看一眼的（没印成 / 不确定印了没） */
export function printNeedsAttention(print) {
  return printItems(print).some((x) => x.state === 'failed' || x.state === 'unsure')
}

/** 已录进 IRS 并核对过的收货单，按完成时间新到旧 */
export function doneReceipts(events) {
  return (Array.isArray(events) ? events : [])
    .filter((e) => e?.robot?.irs_grn_no)
    .sort((a, b) => String(b.robot.verified_at ?? '').localeCompare(String(a.robot.verified_at ?? '')))
}
