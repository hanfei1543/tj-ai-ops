// 新增货品：写动作一律走 tj_gr_api；相近货/状态核对是成员只读查询。见 docs/design/new-item-contract.md。
import { t } from '@/i18n'
import { callGrApi, GrApiError } from './grRpc'
import { supabase } from './supabaseClient'
import { getItemByCode } from './tjPoApi'
import { rankSimilar, similarTokens } from './core/new-item.js'
import type { Item, ItemCategory, ItemMeta, NewItemRequest } from '@/types/tjPo'

export async function getItemMeta(): Promise<ItemMeta> {
  const res = await callGrApi<ItemMeta>('item_meta')
  if (!res || !Array.isArray(res.categories) || !Array.isArray(res.uoms)) throw new Error(t('newitem.err.meta'))
  return { categories: res.categories as ItemCategory[], uoms: res.uoms, supplier_tags: res.supplier_tags ?? {} }
}

export interface ItemRequestSaveInput {
  request_id: string
  category: string
  name: string
  uom: string
  cost: string
  sp1: string
  supplier_code: string
  supplier_tag?: string
  allow_below_cost?: boolean
}

export async function saveItemRequest(input: ItemRequestSaveInput): Promise<NewItemRequest> {
  const res = await callGrApi<NewItemRequest>('item_request_save', { ...input })
  if (!res?.id || !res.item_code || !res.description) throw new Error(t('newitem.err.save'))
  return res
}

export async function listNewItemRequests(): Promise<NewItemRequest[]> {
  const res = await callGrApi<{ items: NewItemRequest[] }>('item_request_list', { limit: 500 })
  if (!Array.isArray(res?.items)) throw new Error(t('newitem.err.list'))
  return res.items
}

export async function cancelItemRequest(id: string): Promise<void> {
  const res = await callGrApi<NewItemRequest>('item_request_cancel', { id })
  if (res?.status !== 'cancelled') throw new Error(t('newitem.err.cancel'))
}

interface RequestRow {
  id: string
  item_code: string
  description: string
  uom: string | null
  purchase_cost: number | null
  sp1: number | null
  status: string
}

const REQUEST_COLUMNS = 'id, item_code, description, uom, purchase_cost, sp1, status'

/** 还没建进 IRS 的新货，按「能加进采购单的货品」形状返回 */
function requestToItem(r: RequestRow): Item {
  return {
    id: r.id,
    code: r.item_code,
    description: r.description,
    uom: r.uom,
    cost: r.purchase_cost,
    selling_price: r.sp1,
    isNew: true,
  }
}

/** 这些货号里还没取消、还没建进 IRS 的新货 */
export async function pendingNewItems(codes: string[]): Promise<Item[]> {
  if (codes.length === 0) return []
  const { data, error } = await supabase
    .from('tj_item_requests')
    .select(REQUEST_COLUMNS)
    .in('item_code', codes)
    .in('status', ['reserved', 'needs_review'])
  if (error) throw error
  return ((data ?? []) as RequestRow[]).map(requestToItem)
}

/** 草稿里的新货可能已被取消（货号会被别的新货再用）：返回已失效的货号 */
export async function cancelledNewItems(lines: { code: string; description: string }[]): Promise<string[]> {
  if (lines.length === 0) return []
  const { data, error } = await supabase
    .from('tj_item_requests')
    .select('item_code, description')
    .in('item_code', lines.map((l) => l.code))
    .neq('status', 'cancelled')
  if (error) throw error
  const live = new Set((data ?? []).map((r) => `${r.item_code}\n${r.description}`))
  return lines.filter((l) => !live.has(`${l.code}\n${l.description}`)).map((l) => l.code)
}

export async function getExistingItem(code: string): Promise<Item | null> {
  return (await getItemByCode(code)) ?? (await pendingNewItems([code]))[0] ?? null
}

/** 库里相近的货（含还没建进 IRS 的新货）：先全词匹配，不够再每次少一个词，按命中词数排序 */
export async function findSimilarItems(name: string): Promise<Item[]> {
  const tokens = similarTokens(name)
  if (tokens.length === 0) return []
  const groups = [tokens]
  if (tokens.length > 1) tokens.forEach((_, i) => groups.push(tokens.filter((__, j) => j !== i)))

  const search = async (words: string[]): Promise<Item[]> => {
    let items = supabase.from('tj_items').select('id, code, description, uom, cost, selling_price')
    let pending = supabase.from('tj_item_requests').select(REQUEST_COLUMNS).in('status', ['reserved', 'needs_review'])
    for (const w of words) {
      items = items.ilike('description', `%${w}%`)
      pending = pending.ilike('description', `%${w}%`)
    }
    const [a, b] = await Promise.all([items.limit(8), pending.limit(8)])
    if (a.error) throw a.error
    if (b.error) throw b.error
    return [...((b.data ?? []) as RequestRow[]).map(requestToItem), ...((a.data ?? []) as Item[])]
  }

  const first = await search(groups[0])
  if (first.length >= 5 || groups.length === 1) return rankSimilar(first, tokens)
  const rest = await Promise.all(groups.slice(1).map(search))
  return rankSimilar([...first, ...rest.flat()], tokens)
}

/** 服务端错误 → 当前界面语言的提示（不把服务端中文原文直接显示出来） */
export function itemErrorText(e: unknown): string {
  if (e instanceof GrApiError) {
    const d = (e.detail && typeof e.detail === 'object' ? e.detail : {}) as Record<string, unknown>
    if (e.code === 'GR_ITEM_DUPLICATE') return t('newitem.err.duplicate', { code: String(d.item_code ?? '') })
    if (e.code === 'GR_ITEM_NAME_TOO_LONG') return t('newitem.err.name_long', { length: String(d.length ?? '') })
    if (e.code === 'GR_ITEM_BELOW_COST') return t('newitem.err.below_cost')
    if (e.code === 'GR_VALIDATION' && typeof d.field === 'string') return t(`newitem.err.field.${d.field}`)
  }
  return e instanceof Error ? e.message : String(e)
}
