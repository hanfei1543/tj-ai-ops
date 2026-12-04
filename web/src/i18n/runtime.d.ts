export type Language = 'zh' | 'en'
export function getLang(): Language
export function setLang(lang: Language): void
export function t(id: string, vars?: Record<string, unknown>): string
