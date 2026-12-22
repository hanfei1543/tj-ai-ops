// 统一收货（GR）域类型：只描述 tj_gr_api 返回的 event / line / task 形状。
// 与 docs/gr-contract.md 对齐；金额/数量保持 decimal string，不做 Number 转换。
import type { GrSourceAllocation } from '@/lib/core/gr-form.js'

export type GrRole = 'staff' | 'approver' | 'executor' | 'admin'

export interface GrSessionInfo {
  roles: GrRole[]
  user_id?: string | null
  is_admin?: boolean
  active?: boolean
  email?: string | null
}

/** 收货行（服务端返回）：输入用 source_allocations，输出用 sources，必须显式映射 */
export interface GrReceiptLine {
  id: string
  line_no: number
  item_code: string
  description: string
  uom: string | null
  unit_price: string
  ordered_qty: string
  accepted_qty: string
  note?: string | null
  /** 打印 barcode 张数（旧数据/旧后端没有该字段 = 0） */
  print_barcode_qty?: number | null
  revision?: number
  /** receipt_get 输出字段 */
  sources?: GrSourceAllocation[]
  /** 兼容 UI 内部结构 */
  source_allocations?: GrSourceAllocation[]
}

/**
 * 机器人回传的「改价核对清单」（只算不改）。内部字段全部可选：网站只展示，缺字段要容错，
 * 不要把这里当强约束。形状来自 scripts/pricing/price-rule.mjs 的 evaluateItem / buildOwnerList，金额均为字符串。
 */
export interface GrPriceNine {
  unitCost?: string
  minPrice?: string
  colour?: string
  sp1?: string
  sp2?: string
  sp3?: string
  list?: string
  inv1?: string
  inv2?: string
}

export interface GrPriceChangeItem {
  itemNo?: string
  newCost?: string
  /** "旧 → 新" 文本（扁平字段，oldValues/newValues 缺失时的退路） */
  colour?: string
  colourPrice?: string
  sp1?: string
  list?: string
  inv1?: string
  marginMultiplier?: string
  /** 机器人写的中文说明（进价比旧 COLOUR 价贵多少），英文界面不用它 */
  increase?: string
  oldValues?: GrPriceNine
  newValues?: GrPriceNine
}

export interface GrPriceAttentionItem {
  itemNo?: string
  /** 状态码：colour_invalid / skip_multi_uom / skip_sp_mismatch / … 未知码回退显示 reason 原文 */
  status?: string
  /** 机器人给的中文原因 */
  reason?: string
}

export interface GrPriceReviewList {
  summary?: {
    total?: number
    change?: number
    noChange?: number
    notApplicable?: number
    needAttention?: number
    byStatus?: Record<string, number>
  }
  changes?: GrPriceChangeItem[]
  attention?: GrPriceAttentionItem[]
}

export interface GrPriceReviewReport {
  schema?: string
  task_id?: string
  grn_no?: string
  generated_at?: string
  /** review_only = 只算不改 */
  mode?: string
  list?: GrPriceReviewList
}

/** task_post_report 存下的报告 + 服务端维护的版本号与时间（receipt_get 每个任务里的 price_review） */
export interface GrPriceReview {
  revision: number
  created_at?: string | null
  updated_at?: string | null
  size_bytes?: number
  report?: GrPriceReviewReport | null
}

/** 单项打印结果：printed=打印机已收走 / sent=已送出未核到 / unsure=不确定 / failed=没印 / none=没填张数 / off=没开 */
export interface GrPrintStep {
  state?: string
  pages?: number
  wanted?: number
  printer?: string
  code?: string | null
  reason?: string
}
export interface GrPrint {
  grn?: GrPrintStep | null
  barcode?: GrPrintStep | null
}

/** 本机任务：永远不代表 IRS 已过账 */
export interface GrTask {
  id: string
  status: string
  po_header_id?: string | null
  irs_po_no?: string | null
  irs_grn_no?: string | null
  payload_sha256?: string | null
  claimed_by?: string | null
  lease_expires_at?: string | null
  save_attempted_at?: string | null
  saved_at?: string | null
  verified_at?: string | null
  bridge_ok?: boolean | null
  last_error?: string | null
  created_at?: string | null
  updated_at?: string | null
  /** 改价核对清单（机器人回传；没有回传就没有这个字段） */
  price_review?: GrPriceReview | null
  /** 打印结果（机器人回传；没有回传就没有这个字段） */
  print_result?: { revision: number; updated_at?: string | null; report?: GrPrint | null } | null
}

export interface GrWarningOrException {
  code?: string
  line_id?: string | null
  po_line_id?: string | null
  detail?: unknown
  message?: string
}

export interface GrReceiptEvent {
  id: string
  event_no?: string | null
  status: string
  revision: number
  po_ids?: string[]
  /** 服务端返回的 PO 编号数组（如 PO-000044），与 po_ids 对应，仅展示用 */
  po_numbers?: string[] | null
  supplier_code?: string | null
  supplier_name?: string | null
  invoice_no?: string | null
  delivery_order_no?: string | null
  receive_date?: string | null
  invoice_date?: string | null
  checked_by?: string | null
  note?: string | null
  submitted_by?: string | null
  submitted_at?: string | null
  /** 服务端真实字段：存在异常/疑似重复单时需要复核（不是 needs_review 事件状态） */
  review_required?: boolean
  allow_exceptions?: boolean
  review_note?: string | null
  approved_by?: string | null
  approved_by_name?: string | null
  approved_at?: string | null
  /** IRS 收货单号（来自处理记录，列表摘要也带出） */
  irs_grn_no?: string | null
  /** 已录进 IRS 并核对过的那次处理 + 打印结果摘要；还没开好就是 null */
  robot?: { irs_po_no?: string | null; irs_grn_no?: string | null; verified_at?: string | null; print?: GrPrint | null } | null
  released_at?: string | null
  payload_sha256?: string | null
  warnings?: GrWarningOrException[] | string[]
  exceptions?: GrWarningOrException[]
  exception_count?: number
  created_at?: string | null
  updated_at?: string | null
  lines?: GrReceiptLine[]
  tasks?: GrTask[]
  missing_mappings?: string[]
}

export type { GrSourceAllocation }
