// gr-form.js 的类型声明（TS 侧只需类型，不重复实现逻辑）

export const DRAFT_STORAGE_PREFIX: string
export const RECEIPT_ROLES: readonly string[]
export const RECEIVABLE_PO_STATUSES: readonly string[]

export interface DecimalOk {
  ok: true
  value: string
}
export interface DecimalErr {
  ok: false
  error: string
}
export type DecimalResult = DecimalOk | DecimalErr

export interface GrSourceAllocation {
  po_header_id: string
  po_line_id: string
  accepted_qty: string
  /** 服务端返回的 PO 编号（po_id，如 PO-000044），仅展示用 */
  po_number?: string | null
}

export interface GrFormLine {
  id: string
  line_no: number
  item_code: string
  description: string
  uom: string | null
  unit_price: string
  ordered_qty: string
  accepted_qty: string
  note: string
  /** 打印 barcode 张数（输入框原文；空=0=不打印）。保存时转成整数 */
  print_barcode_qty?: string
  source_allocations: GrSourceAllocation[]
}

export interface GrFormHeader {
  invoice_no: string
  delivery_order_no: string
  receive_date: string
  invoice_date: string | null
  checked_by: string
  note: string
}

export interface GrValidation {
  ok: boolean
  errors: Array<{ path: string; message: string }>
  exceptions: Array<{ code: string; message: string; line_no?: number }>
  canSaveDraft: boolean
  canSubmit: boolean
  requires_exception_approval: boolean
  submit_blocked_reason: string
  has_document_number: boolean
}

export interface GrCapabilities {
  roles: string[]
  isStaff: boolean
  canSubmit: boolean
  canApprove: boolean
  canRelease: boolean
  canTaskResult: boolean
  isAdmin: boolean
}

export interface ReceiptSavePayload {
  id: string
  revision: number
  po_ids: string[]
  invoice_no: string
  delivery_order_no: string
  receive_date: string
  invoice_date: string | null
  checked_by: string
  note: string
  lines: Array<Omit<GrFormLine, 'print_barcode_qty'> & { print_barcode_qty: number }>
}

export const MAX_PRINT_BARCODE_QTY: number
export function parsePrintBarcodeQty(raw: unknown): { ok: true; value: number } | { ok: false }

export function isValidDateOnly(value: unknown): boolean
export function parseDecimalString(
  raw: unknown,
  opts?: { field?: string; allowZero?: boolean },
): DecimalResult
export function addDecimalStrings(values: unknown[]): string
export function compareDecimalStrings(a: unknown, b: unknown): 1 | 0 | -1
export function normalizeRoles(raw: unknown): string[]
export function capabilities(identity: { roles?: unknown } | null | undefined): GrCapabilities
export function isReceivablePoStatus(status: unknown): boolean
export function isCombinableSource(po: {
  po_type?: string | null
  status?: string | null
  frozen?: boolean | null
} | null | undefined): boolean
export function documentNumbersPresent(header: {
  invoice_no?: string | null
  delivery_order_no?: string | null
} | null | undefined): boolean
export function receiptRedoLock(event: {
  status?: string | null
  released_at?: string | null
  tasks?: unknown[] | null
} | null | undefined): { code: string; terminal: boolean; tone: 'done' | 'processing' | 'review'; message: string } | null
export function buildMappingEvidence(input: {
  checkedBy?: string | null
  evidenceRef?: string | null
  method?: string | null
  confirmed?: boolean
  now?: () => Date
}): {
  checked_by: string
  checked_at: string
  evidence_ref: string
  method: string
  confirmed: true
}
export function receiptStatusBadge(status: unknown): {
  label: string
  cls: string
  raw: string
  known: boolean
}
export function taskStatusBadge(status: unknown): {
  label: string
  raw: string
  irs_confirmed: false
}
export function validateReceiptForm(input: {
  header: Partial<GrFormHeader>
  lines: Array<Partial<GrFormLine>>
  identity?: { roles?: unknown } | null
}): GrValidation
export function buildReceiptSavePayload(input: {
  receiptId: string
  revision: number
  selectedPoIds?: string[]
  header: Partial<GrFormHeader>
  lines: Array<Partial<GrFormLine>>
}): ReceiptSavePayload
export function draftIdentityKey(poIds: string[]): string

interface DraftStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface ReceiptDraftSession {
  key: string
  readonly receiptId: string
  readonly revision: number
  readonly submitted: boolean
  isBusy(): boolean
  begin(op: 'save' | 'submit'): boolean
  end(): void
  saveResult(event: { id?: string; revision?: number } | null | undefined): void
  adoptDraft(input: { receipt_id?: string; revision?: number }): void
  submitResult(event: { status?: string; revision?: number } | null | undefined): void
}

export function createReceiptDraftSession(input: {
  storage: DraftStorage
  poIds: string[]
  newId?: () => string
  now?: () => Date
  seed?: { receipt_id: string; revision?: number } | null
}): ReceiptDraftSession
