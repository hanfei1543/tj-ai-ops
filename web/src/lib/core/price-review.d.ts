// price-review.js 的类型声明（界面结构；机器人 JSON 的原始类型在 types/tjGr.ts）

export const PRICE_REVIEW_SCHEMA: string
export const PRICE_FIELDS: readonly { key: string; label: string }[]
export const KNOWN_STATUS: readonly string[]
export const MAX_SHOWN: number

export interface PriceFieldView {
  key: string
  /** IRS 画面上的英文叫法 */
  label: string
  old: string
  new: string
  changed: boolean
}

export interface PriceChangeCard {
  itemNo: string
  name: string
  /** 旧进价（IRS 里原来的 Unit Cost），可能为空 */
  oldCost: string
  newCost: string
  /** 旧 / 新 COLOUR 对应的价钱（只在机器人给了时才有） */
  colourPrice: { old: string; new: string } | null
  fields: PriceFieldView[]
  changedCount: number
}

export interface PriceAttentionItem {
  itemNo: string
  name: string
  status: string
  /** 机器人给的中文原因（可能为空） */
  reason: string
}

export interface PriceRestItem {
  itemNo: string
  name: string
}

export interface PriceReviewView {
  revision: number
  updatedAt: string | null
  generatedAt: string | null
  grnNo: string | null
  mode: string | null
  reviewOnly: boolean
  /** 报告里没有可识别的 list（格式不认识） */
  unreadable: boolean
  counts: { change: number; attention: number; rest: number }
  changes: PriceChangeCard[]
  attention: PriceAttentionItem[]
  /** 只有个数对得上才有名单；否则为空数组，只显示 counts.rest */
  rest: PriceRestItem[]
  restListed: boolean
}

export function sameValue(a: unknown, b: unknown): boolean
export function buildNameMap(lines: unknown): Map<string, string>
export function buildPriceReviewView(pr: unknown, lines: unknown): PriceReviewView | null
export function summaryParts(view: PriceReviewView | null): { kind: 'change' | 'attention' | 'rest'; n: number }[]
export function attentionReason(
  item: { status?: string | null; reason?: string | null },
  lang: 'zh' | 'en',
  t: (id: string) => string,
): string
