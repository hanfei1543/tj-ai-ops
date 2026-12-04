import { getLang, setLang } from '@/i18n'

export default function LanguageSwitch() {
  const next = getLang() === 'zh' ? 'en' : 'zh'
  const label = next === 'en' ? 'English' : '中文'
  return (
    <div className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-5xl justify-end px-4 py-1.5 md:px-8">
        <button
          type="button"
          lang={next === 'en' ? 'en' : 'zh-CN'}
          aria-label={label}
          onClick={() => setLang(next)}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
        >
          {next === 'en' ? 'EN' : label}
        </button>
      </div>
    </div>
  )
}
