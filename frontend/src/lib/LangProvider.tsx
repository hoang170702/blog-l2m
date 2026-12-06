import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { getLang, LangContext, persistLang, translate, type Lang, type LangValue } from './i18n'

/** Holds the interface language; `useLang()` (lib/i18n.ts) reads it. */
export function LangProvider({ children, initial }: { children: ReactNode; initial?: Lang }) {
  const [lang, setCurrent] = useState<Lang>(() => initial ?? getLang())
  const setLang = useCallback((next: Lang) => {
    persistLang(next)
    setCurrent(next)
  }, [])
  const value = useMemo<LangValue>(
    () => ({ lang, setLang, t: (key, vars) => translate(lang, key, vars) }),
    [lang, setLang],
  )
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>
}
