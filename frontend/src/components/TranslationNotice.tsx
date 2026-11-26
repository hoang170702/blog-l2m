import { useQuery } from '@tanstack/react-query'
import type { PostDetail } from '../api/types'
import { useLang, type Lang } from '../lib/i18n'
import { supabase } from '../lib/supabase'
import { googleTranslateUrl, translatePost } from '../lib/translate'

export type TranslationState = 'original' | 'translating' | 'translated' | 'unavailable'

/**
 * In EN, translates the post on demand (lib/translate.ts tiers) and returns what to show.
 * The original is shown while translating and when no tier is available.
 */
export function useTranslatedPost(post: PostDetail, lang: Lang) {
  const translation = useQuery({
    queryKey: ['translation', post.id, post.publishedAt, lang],
    queryFn: () => translatePost(post, 'en', { client: supabase }),
    enabled: lang === 'en',
    retry: false,
    staleTime: Infinity,
  })
  const state: TranslationState =
    lang !== 'en'
      ? 'original'
      : translation.isPending
        ? 'translating'
        : translation.isError
          ? 'unavailable'
          : 'translated'
  const shown = state === 'translated' && translation.data ? { ...post, ...translation.data } : post
  return { shown, state }
}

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
