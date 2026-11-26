import { useState } from 'react'
import { getTheme, setTheme, type Theme } from '../lib/theme'
import { useLang } from '../lib/i18n'

export function ThemeToggle() {
  const [theme, setCurrent] = useState<Theme>(() => getTheme())
  const { t } = useLang()
  const next: Theme = theme === 'dark' ? 'light' : 'dark'
  return (
    <button
      type="button"
      onClick={() => {
        setTheme(next)
        setCurrent(next)
      }}
      aria-label={
        next === 'dark' ? t('Chuyển sang giao diện tối') : t('Chuyển sang giao diện sáng')
      }
      title={next === 'dark' ? t('Giao diện tối') : t('Giao diện sáng')}
      className="btn-ghost h-10 w-10 p-0 text-base"
    >
      {theme === 'dark' ? '☀️' : '🌙'}
    </button>
  )
}
