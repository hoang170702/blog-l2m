import { useEffect } from 'react'
import { useLang } from '../lib/i18n'
import { useDocumentTitle } from '../lib/useDocumentTitle'

// The board game is a static export copied to public/board-game by scripts/sync-board-game.mjs.
// Same origin, so the iframe needs no CSP change.
export const GAME_URL = `${import.meta.env.BASE_URL}board-game/`

/**
 * Asks the browser for full screen. Must run inside the click that opens the game (browsers only
 * allow it from a user gesture); browsers without it (iPhone Safari) still get the full-window overlay.
 */
export function requestGamesFullscreen() {
  const root = document.documentElement
  if (!document.fullscreenElement && root.requestFullscreen) {
    root.requestFullscreen().catch(() => {})
  }
}

function exitFullscreen() {
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => {})
  }
}

/** The board game over the whole window, shown while the route is /games. */
export function GamesOverlay({ onClose }: { onClose: () => void }) {
  const { t } = useLang()
  useDocumentTitle('Board game')

  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.fullscreenElement) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  function close() {
    exitFullscreen()
    onClose()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Board game"
      className="fixed inset-0 z-50 bg-canvas"
    >
      <iframe src={GAME_URL} title="Board game" allow="fullscreen" className="h-full w-full" />
      <button
        type="button"
        onClick={close}
        aria-label={t('Đóng board game')}
        title={t('Đóng board game')}
        className="btn-primary fixed top-3 right-3 z-50 grid h-10 w-10 place-items-center rounded-full p-0 text-lg shadow-glow"
      >
        ✕
      </button>
    </div>
  )
}
