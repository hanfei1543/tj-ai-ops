// 新增货品的纯函数（无 IO）：价格预览与品名拼接。
// 口径与 scripts/pricing/（fixed-decimal / colour-code / price-rule）及迁移 20261223b 的 item_request_save 一致，
// 见 docs/design/new-item-contract.md。这里只做界面预览与提交前检查，最终以服务端为准。
// 全程定点 BigInt，不用浮点。

const SCALE = 10n ** 10n
const TENTH = SCALE / 10n
const LETTER_OF = ['', 'G', 'O', 'L', 'D', 'H', 'A', 'R', 'V', 'E']
export const NAME_MAX = 50
export const TAG_PATTERN = /^[A-Z0-9&./+-]{1,12}$/

/** 十进制字符串（最多 6 位小数，与服务端一致）→ 定点 BigInt；不合法返回 null */
function parseMoney(input) {
  const m = /^(\d+)(?:\.(\d{1,6}))?$/.exec(String(input ?? '').trim())
  if (!m) return null
  return BigInt(m[1]) * SCALE + BigInt((m[2] ?? '').padEnd(10, '0'))
}

/** 至少 2 位小数，多余的尾随 0 去掉（12.40、21.30、12.896） */
function fmt(v) {
  const frac = (v % SCALE).toString().padStart(10, '0').replace(/0+$/, '').padEnd(2, '0')
  return `${v / SCALE}.${frac}`
}

const ceilTo = (v, step) => ((v + step - 1n) / step) * step

/** COLOUR 暗码；price 须是 0.10 的整数倍且 0.10 ≤ price < 10000 */
export function encodeColour(price) {
  const tenths = price / TENTH
  const t = Number(tenths % 10n)
  const whole = Number(tenths / 10n)
  const u = whole % 10
  let high = ''
  for (const [div, mark] of [[1000, 'Z'], [100, 'T'], [10, 'S']]) {
    const d = Math.floor(whole / div) % 10
    if (d) high += LETTER_OF[d] + mark
  }
  if (u !== 0) return high + LETTER_OF[u] + LETTER_OF[t] + 'Y'
  if (t === 0) return high + 'Y'
  return high + (high === '' ? '' : 'Y') + LETTER_OF[t] + 'X'
}

/**
 * 进货价 + 卖价 → 自动算出的栏。输入不合法的那一侧留 null。
 * @param {string} costText
 * @param {string} sp1Text
 */
export function previewPrices(costText, sp1Text) {
  let cost = parseMoney(costText)
  let colourPrice = cost === null ? null : ceilTo(cost, TENTH)
  if (cost !== null && (cost <= 0n || colourPrice >= 10000n * SCALE)) cost = colourPrice = null
  let sp1 = parseMoney(sp1Text)
  if (sp1 !== null && (sp1 <= 0n || sp1 >= 1000000n * SCALE)) sp1 = null
  return {
    min: cost === null ? null : fmt(cost),
    colourPrice: colourPrice === null ? null : fmt(colourPrice),
    colour: colourPrice === null ? null : encodeColour(colourPrice),
    // INV1 = colourPrice × 1.04，不进位
    inv1: colourPrice === null ? null : fmt((colourPrice * 104n) / 100n),
    sp: sp1 === null ? null : fmt(sp1),
    // List = SP1 ÷ 0.8 往上进到 0.10
    list: sp1 === null ? null : fmt(ceilTo(sp1 * 5n, 4n * TENTH) / 4n),
    belowCost: sp1 !== null && colourPrice !== null && sp1 < colourPrice,
  }
}

/** 手机键盘自动打出的弯引号 → 直引号（品名常带 1/2" 和 'TAG'） */
export function plainQuotes(name) {
  return String(name ?? '').replace(/[\u2018\u2019\u2032]/g, "'").replace(/[\u201c\u201d\u2033]/g, '"')
}

/**
 * 完整品名：压缩空格、大写、末尾加 'TAG'（店员自己写过的同一个去掉）。超长不截断。
 * @param {string} name
 * @param {string|null|undefined} tag
 * @returns {{description: string, error: 'empty'|'ascii'|'long'|null}}
 */
export function buildItemName(name, tag) {
  let v = plainQuotes(name).replace(/\s+/g, ' ').trim()
  if (!/^[ -~]*$/.test(v)) return { description: v, error: 'ascii' }
  v = v.toUpperCase()
  const t = String(tag ?? '').trim().toUpperCase()
  const suffix = t ? `'${t}'` : ''
  while (suffix && v.endsWith(suffix)) v = v.slice(0, -suffix.length).trimEnd()
  if (!v) return { description: '', error: 'empty' }
  const description = suffix ? `${v} ${suffix}` : v
  return { description, error: description.length > NAME_MAX ? 'long' : null }
}

/** 找相近货用的词：去掉查询通配/语法字符，单字不算，最多 6 个 */
export function similarTokens(name) {
  return String(name ?? '')
    .toUpperCase()
    .replace(/[%_\\()*,.'"]/g, ' ')
    .split(/\s+/)
    .filter((x) => x.length >= 2)
    .slice(0, 6)
}

/** 按命中词数排序、按货号去重 */
export function rankSimilar(rows, tokens, limit = 8) {
  const seen = new Map()
  for (const r of rows) if (!seen.has(r.code)) seen.set(r.code, r)
  const hits = (r) => tokens.filter((x) => String(r.description).toUpperCase().includes(x)).length
  return [...seen.values()]
    .sort((a, b) => hits(b) - hits(a) || String(a.description).localeCompare(String(b.description)))
    .slice(0, limit)
}
