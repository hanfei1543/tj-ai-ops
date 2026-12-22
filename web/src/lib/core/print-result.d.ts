import type { GrPrint, GrReceiptEvent } from '@/types/tjGr'
export interface PrintItem {
  kind: 'grn' | 'barcode'
  state: 'printed' | 'sent' | 'unsure' | 'failed'
  pages: number | null
  wanted: number | null
  printer: string
  reason: string
}
export function printItems(print?: GrPrint | null): PrintItem[]
export function printNeedsAttention(print?: GrPrint | null): boolean
export function doneReceipts(events: GrReceiptEvent[]): GrReceiptEvent[]
