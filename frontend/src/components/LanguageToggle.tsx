import { useLang } from '../lib/i18n'

/** VI ⇄ EN for the public interface (D2); on a post the content is translated on demand too. */
export function LanguageToggle() {
  const { lang, setLang, t } = useLang()
  const next = lang === 'en' ? 'vi' : 'en'
  return (
    <button
      type="button"
      onClick={() => setLang(next)}
      aria-label={next === 'en' ? t('Chuyển sang tiếng Anh') : t('Chuyển sang tiếng Việt')}
      title={next === 'en' ? t('Chuyển sang tiếng Anh') : t('Chuyển sang tiếng Việt')}
      className="btn-ghost h-10 px-3 text-xs font-bold tracking-wide"
    >
      {next.toUpperCase()}
    </button>
  )
}
