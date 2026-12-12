import { useEffect } from 'react'
import { useLang } from '../lib/i18n'

// The board game is a static export copied to public/blog-l2m/board-game by scripts/sync-board-game.mjs.
// The export is built for that absolute path (its URLs carry the prefix), so the link does not use BASE_URL.
export const GAME_URL = '/blog-l2m/board-game/'

/** Old /games links go straight to the game page. */
export function GamesRedirect() {
  const { t } = useLang()
  useEffect(() => {
    window.location.replace(GAME_URL)
  }, [])
  return (
    <p className="text-muted">
      <a href={GAME_URL} className="font-semibold text-primary">
        {t('Đang mở board game…')}
      </a>
    </p>
  )
}
