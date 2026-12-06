import { useEffect } from 'react'
import { useLang } from '../lib/i18n'

// The board game is a static export copied to public/board-game by scripts/sync-board-game.mjs.
export const GAME_URL = `${import.meta.env.BASE_URL}board-game/`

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
