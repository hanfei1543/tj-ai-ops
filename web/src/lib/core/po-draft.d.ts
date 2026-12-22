// po-draft.js 的类型声明（实现见 po-draft.js）
export interface DraftItem {
  id: string
  code: string
  description: string
  uom: string | null
  cost: number | null
  selling_price: number | null
  isNew?: boolean
}

export interface DraftLine {
  lineId: string | null
  item: DraftItem | null
  itemQuery: string
  qty: string
  unitPrice: string
}

export interface DraftSnapshot {
  supplier: { id: string; code: string; name: string } | null
  notes: string
  lines: DraftLine[]
}

export interface ParsedDraft {
  snapshot: DraftSnapshot
  savedAt: number
  base: string | null
}

/** 最小 Storage 形状（localStorage 或测试假实现） */
export interface DraftStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export const DRAFT_VERSION: number
export const DRAFT_KEY_PREFIX: string
export const DRAFT_MAX_CHARS: number

export function draftKey(userKey: string | null | undefined, poId?: string | null): string
export function normalizeSnapshot(raw: unknown): DraftSnapshot | null
export function snapshotsEqual(a: unknown, b: unknown): boolean
export function isBlankSnapshot(snapshot: unknown): boolean
export function serializeDraft(
  snapshot: unknown,
  opts?: { now?: number; base?: string | null },
): string | null
export function parseDraft(text: unknown): ParsedDraft | null
export function getLocalStorage(scope?: unknown): DraftStorage | null
export function loadDraft(storage: DraftStorage | null, key: string): ParsedDraft | null
export function saveDraft(
  storage: DraftStorage | null,
  key: string,
  snapshot: unknown,
  opts?: { now?: number; base?: string | null },
): { ok: boolean; savedAt?: number }
export function clearDraft(storage: DraftStorage | null, key: string): boolean
export function syncDraft(
  storage: DraftStorage | null,
  key: string,
  snapshot: unknown,
  baseline: unknown,
  opts?: { now?: number; base?: string | null },
): { status: 'saved'; savedAt: number } | { status: 'cleared' } | { status: 'failed' }
export function formatDraftTime(ms: number, withDate?: boolean): string
