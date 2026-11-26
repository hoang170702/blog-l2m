import { fireEvent, render, screen } from '@testing-library/react'
import { LanguageToggle } from '../components/LanguageToggle'
import { en, fill, getLang, persistLang, translate, useLang } from './i18n'
import { LangProvider } from './LangProvider'

function Probe() {
  const { lang, t } = useLang()
  return (
    <p>
      {lang}:{t('Viết bài')}:{t('{n} lượt xem', { n: 3 })}:{t('không có trong từ điển')}
    </p>
  )
}

describe('i18n', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.lang = ''
  })

  it('defaults to Vietnamese and persists English', () => {
    expect(getLang()).toBe('vi')
    persistLang('en')
    expect(getLang()).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    expect(getLang({ getItem: () => 'fr' })).toBe('vi')
  })

  it('translates known keys, fills placeholders, falls back to Vietnamese', () => {
    expect(translate('en', 'Viết bài')).toBe('Write')
    expect(translate('en', '{n} lượt xem', { n: 3 })).toBe('3 views')
    expect(translate('vi', '{n} lượt xem', { n: 3 })).toBe('3 lượt xem')
    expect(translate('en', 'không có trong từ điển')).toBe('không có trong từ điển')
    expect(fill('{a}-{b}', { a: 1 })).toBe('1-{b}')
  })

  it('every dictionary value keeps the placeholders of its key', () => {
    for (const [key, value] of Object.entries(en)) {
      const keyVars = [...key.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
      const valueVars = [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
      expect(valueVars, key).toEqual(keyVars)
    }
  })

  it('the toggle switches the interface and remembers it', () => {
    render(
      <LangProvider>
        <LanguageToggle />
        <Probe />
      </LangProvider>,
    )
    expect(screen.getByText('vi:Viết bài:3 lượt xem:không có trong từ điển')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Chuyển sang tiếng Anh' }))
    expect(screen.getByText('en:Write:3 views:không có trong từ điển')).toBeInTheDocument()
    expect(localStorage.getItem('lang')).toBe('en')
    expect(screen.getByRole('button', { name: 'Switch to Vietnamese' })).toBeInTheDocument()
  })
})
