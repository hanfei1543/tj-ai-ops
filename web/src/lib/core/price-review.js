// 改价核对清单（price_review）的纯函数：把机器人回传的 JSON 整理成界面要显示的结构。
// 原则：
//  - 全部宽松解析、绝不抛错：机器人 JSON 可能缺字段/类型不对，一份脏数据不能让收货详情页打不开。
//  - 计算不在网站做：这里只搬运、对照、分组；金额一律保持字符串，不转 Number。
//  - 机器人 JSON 形状见 scripts/pricing/price-rule.mjs 的 buildOwnerList / evaluateItem：
//    { schema:'tj.gr.price_review.v1', task_id, grn_no, generated_at, mode:'review_only',
//      list:{ summary:{total,change,noChange,notApplicable,needAttention,byStatus},
//             changes:[{itemNo,newCost,colour,colourPrice,sp1,list,inv1,marginMultiplier,increase,oldValues,newValues}],
//             attention:[{itemNo,status,reason}] } }

export const PRICE_REVIEW_SCHEMA = 'tj.gr.price_review.v1'

/** 九个栏，顺序与 IRS 画面一致；label 保持 IRS 画面上的英文叫法（中英文界面都不翻译）。 */
export const PRICE_FIELDS = [
  { key: 'unitCost', label: 'Unit Cost' },
  { key: 'minPrice', label: 'Min. Price' },
  { key: 'colour', label: 'Colour' },
  { key: 'list', label: 'List Price' },
  { key: 'sp1', label: 'SP 1' },
  { key: 'sp2', label: 'SP 2' },
  { key: 'sp3', label: 'SP 3' },
  { key: 'inv1', label: 'INV Price 1' },
  { key: 'inv2', label: 'INV Price 2' },
]

/** 有人话文案（i18n: gr.price.reason.<code>）的状态码；其他状态码回退显示机器人原文。 */
export const KNOWN_STATUS = [
  'colour_invalid',
  'invalid_input',
  'skip_multi_uom',
  'skip_sp_mismatch',
  'skip_bad_base',
  'skip_negative_margin',
  'skip_out_of_range',
  'not_applicable',
  'no_change',
]

/** 单个分组最多渲染多少张卡（512KB 的极端清单也不卡死手机） */
export const MAX_SHOWN = 200

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

function text(v) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  return ''
}

function shortText(v, max = 300) {
  const s = text(v).trim()
  return s.length > max ? `${s.slice(0, max)}…` : s
}

function count(v) {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d{1,9}$/.test(v.trim()) ? Number(v) : NaN
  return Number.isInteger(n) && n >= 0 ? n : null
}

/** 两个金额/文本是否「一样」：纯数字按十进制数值比（2.50 与 2.5 一样），其他按去空格后的文本比。 */
export function sameValue(a, b) {
  const x = text(a).trim()
  const y = text(b).trim()
  const num = /^-?\d+(\.\d+)?$/
  if (num.test(x) && num.test(y)) return normDec(x) === normDec(y)
  return x === y
}

function normDec(s) {
  let [i, f = ''] = s.replace(/^-/, '').split('.')
  f = f.replace(/0+$/, '')
  i = i.replace(/^0+(?=\d)/, '')
  const neg = s.startsWith('-') && (i !== '0' || f !== '') ? '-' : ''
  return `${neg}${i}${f ? `.${f}` : ''}`
}

function splitArrow(v) {
  const s = text(v)
  const idx = s.indexOf('→')
  if (idx < 0) return null
  return [s.slice(0, idx).trim(), s.slice(idx + 1).trim()]
}

/** 货名查找表：收货行 item_code → description（取第一次出现） */
export function buildNameMap(lines) {
  const m = new Map()
  if (!Array.isArray(lines)) return m
  for (const l of lines) {
    if (!isObj(l)) continue
    const code = text(l.item_code).trim()
    if (code && !m.has(code)) m.set(code, text(l.description).trim())
  }
  return m
}

/** 一个「要改价」的货 → 卡片结构。旧/新九栏优先用 oldValues/newValues，缺失时退回扁平的 "旧 → 新" 文本。 */
function buildChangeCard(raw, names) {
  if (!isObj(raw)) return null
  const itemNo = text(raw.itemNo).trim()
  if (!itemNo) return null
  const ov = isObj(raw.oldValues) ? raw.oldValues : null
  const nv = isObj(raw.newValues) ? raw.newValues : null
  const flat = { colour: splitArrow(raw.colour), list: splitArrow(raw.list), sp1: splitArrow(raw.sp1), inv1: splitArrow(raw.inv1) }

  const fields = []
  for (const f of PRICE_FIELDS) {
    let oldV = ov ? text(ov[f.key]).trim() : ''
    let newV = nv ? text(nv[f.key]).trim() : ''
    if (!ov && !nv && flat[f.key]) {
      oldV = flat[f.key][0]
      newV = flat[f.key][1]
    }
    // 两边都没有就不显示这一栏
    if (oldV === '' && newV === '') {
      if (!(ov || nv)) continue
    }
    fields.push({ key: f.key, label: f.label, old: oldV, new: newV, changed: !sameValue(oldV, newV) })
  }

  const oldCost = ov ? text(ov.unitCost).trim() : ''
  const newCost = text(raw.newCost).trim() || (nv ? text(nv.unitCost).trim() : '')
  const cp = splitArrow(raw.colourPrice)
  return {
    itemNo,
    name: names.get(itemNo) ?? '',
    oldCost,
    newCost,
    colourPrice: cp ? { old: cp[0], new: cp[1] } : null,
    fields,
    changedCount: fields.filter((x) => x.changed).length,
  }
}

/**
 * 把一个任务的 price_review（服务端返回的 {revision, created_at, updated_at, report}）整理成界面结构。
 * 返回 null = 没有数据（区块不显示）；任何异常形状都返回安全的结构，不抛错。
 * @param {unknown} pr task.price_review
 * @param {unknown} lines 收货行（用来补货名、推出「不用改的」）
 */
export function buildPriceReviewView(pr, lines) {
  try {
    if (!isObj(pr)) return null
    const report = isObj(pr.report) ? pr.report : null
    if (!report) return null
    const names = buildNameMap(lines)
    const list = isObj(report.list) ? report.list : null
    const summary = list && isObj(list.summary) ? list.summary : {}

    const changes = []
    const attention = []
    if (list) {
      for (const c of Array.isArray(list.changes) ? list.changes : []) {
        const card = buildChangeCard(c, names)
        if (card) changes.push(card)
      }
      for (const a of Array.isArray(list.attention) ? list.attention : []) {
        if (!isObj(a)) continue
        const itemNo = text(a.itemNo).trim()
        if (!itemNo) continue
        attention.push({
          itemNo,
          name: names.get(itemNo) ?? '',
          status: text(a.status).trim(),
          reason: shortText(a.reason),
        })
      }
    }

    // 「不用改的」：机器人清单只给个数，货号货名从收货行里推（收货行里既不在「要改」也不在「要看」里的）。
    // 只有个数对得上才列名单，对不上（例如一张收货单拆成多个任务）就只显示个数，宁可少显示也不张冠李戴。
    const used = new Set([...changes, ...attention].map((x) => x.itemNo))
    const seen = new Set()
    const restCandidates = []
    for (const [code, name] of names) {
      if (used.has(code) || seen.has(code)) continue
      seen.add(code)
      restCandidates.push({ itemNo: code, name })
    }
    const noChange = count(summary.noChange)
    const notApplicable = count(summary.notApplicable)
    const restCount =
      noChange !== null || notApplicable !== null
        ? (noChange ?? 0) + (notApplicable ?? 0)
        : count(summary.total) !== null
          ? Math.max(0, count(summary.total) - changes.length - attention.length)
          : restCandidates.length
    const restListed = restCandidates.length === restCount

    const changeCount = count(summary.change) ?? changes.length
    const attentionCount = count(summary.needAttention) ?? attention.length

    const mode = text(report.mode).trim()
    return {
      revision: count(pr.revision) ?? 1,
      updatedAt: text(pr.updated_at).trim() || null,
      generatedAt: text(report.generated_at).trim() || null,
      grnNo: text(report.grn_no).trim() || null,
      mode: mode || null,
      /** 只有 review_only（或没写）才能对店主说「还没有改 IRS」 */
      reviewOnly: mode === '' || mode === 'review_only',
      unreadable: !list,
      counts: { change: changeCount, attention: attentionCount, rest: restCount },
      changes,
      attention,
      rest: restListed ? restCandidates : [],
      restListed,
    }
  } catch {
    return null
  }
}

/** 顶部一句话摘要的各段（只含非 0 的）。返回 [{kind:'change'|'attention'|'rest', n}]，界面按 i18n 拼接。 */
export function summaryParts(view) {
  if (!view) return []
  const out = []
  if (view.counts.change > 0) out.push({ kind: 'change', n: view.counts.change })
  if (view.counts.attention > 0) out.push({ kind: 'attention', n: view.counts.attention })
  if (view.counts.rest > 0) out.push({ kind: 'rest', n: view.counts.rest })
  return out
}

/**
 * 「需要你看的」一条的原因文案。
 * 中文界面：用机器人 JSON 里的中文原因（带具体数字）；没有原因就用状态码对应的人话。
 * 英文界面：按状态码映射成英文；未知状态码回退显示原文（再没有就显示状态码）。
 * @param {{status:string, reason:string}} item
 * @param {'zh'|'en'} lang
 * @param {(id:string)=>string} t 当前语言的取词函数
 */
export function attentionReason(item, lang, t) {
  const status = text(item?.status).trim()
  const reason = text(item?.reason).trim()
  const known = KNOWN_STATUS.includes(status)
  if (lang === 'en') {
    if (known) return t(`gr.price.reason.${status}`)
    return reason || status || t('gr.price.reason.unknown')
  }
  if (reason) return reason
  if (known) return t(`gr.price.reason.${status}`)
  return status || t('gr.price.reason.unknown')
}
