import { useLang } from '../lib/i18n'
import { googleTranslateUrl } from '../lib/translate'
import type { TranslationState } from '../lib/useTranslatedPost'

/** One line above the body: machine-translation notice, progress, or the Google Translate link. */
export function TranslationNotice({ state }: { state: TranslationState }) {
  const { t, setLang } = useLang()
  if (state === 'original') return null
  return (
    <p
      role="status"
      className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted"
    >
      {state === 'translating' && <span>{t('Đang dịch…')}</span>}
      {state === 'translated' && (
        <>
          <span>{t('Bản dịch máy từ tiếng Việt')}</span>
          <button
            type="button"
            onClick={() => setLang('vi')}
            className="font-semibold text-primary hover:underline"
          >
            {t('Xem bản gốc')}
          </button>
        </>
      )}
      {state === 'unavailable' && (
        <>
          <span>{t('Không dịch được trong trang này.')}</span>
          <a
            href={googleTranslateUrl(window.location.href)}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-primary hover:underline"
          >
            {t('Mở bản dịch trên Google Dịch')} ↗
          </a>
        </>
      )}
    </p>
  )
}
