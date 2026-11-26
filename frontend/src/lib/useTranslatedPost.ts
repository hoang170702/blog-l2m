import { useQuery } from '@tanstack/react-query'
import type { PostDetail } from '../api/types'
import type { Lang } from './i18n'
import { supabase } from './supabase'
import { translatePost } from './translate'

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
