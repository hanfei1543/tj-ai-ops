export const NAME_MAX: number
export const TAG_PATTERN: RegExp
export interface PricePreview {
  min: string | null
  colourPrice: string | null
  colour: string | null
  inv1: string | null
  sp: string | null
  list: string | null
  belowCost: boolean
}
export function encodeColour(price: bigint): string
export function previewPrices(costText: string, sp1Text: string): PricePreview
export function plainQuotes(name: string): string
export function buildItemName(
  name: string,
  tag: string | null | undefined,
): { description: string; error: 'empty' | 'ascii' | 'long' | null }
export function similarTokens(name: string): string[]
export function rankSimilar<T extends { code: string; description: string }>(rows: T[], tokens: string[], limit?: number): T[]
