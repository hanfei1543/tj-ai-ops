import zh from './zh.json' with { type: 'json' }
import en from './en.json' with { type: 'json' }

const STORAGE_KEY = 'tj_lang'

export function getLang() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'zh'
  } catch {
    return 'zh'
  }
}

export function setLang(lang) {
  if (lang !== 'zh' && lang !== 'en' || lang === getLang()) return
  try {
    window.localStorage.setItem(STORAGE_KEY, lang)
  } catch {
    // Reloading without a saved preference would not change the language.
    return
  }
  window.location.reload()
}

const lang = getLang()
const dictionary = lang === 'en' ? en : zh
if (typeof document !== 'undefined') {
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN'
  document.title = t('shell.document_title')
}

export function t(id, vars = {}) {
  const message = (Object.hasOwn(dictionary, id) ? dictionary[id] : zh[id])
  return (typeof message === 'string' ? message : id).replace(/\{(\w+)\}/g, (token, name) =>
    Object.hasOwn(vars, name) ? String(vars[name]) : token,
  )
}
