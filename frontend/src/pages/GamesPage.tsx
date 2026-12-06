import { useRef } from 'react'
import { useLang } from '../lib/i18n'
import { useDocumentTitle } from '../lib/useDocumentTitle'

// The board game is a static export copied to public/board-game by scripts/sync-board-game.mjs.
// Same origin, so the iframe needs no CSP change.
export const GAME_URL = `${import.meta.env.BASE_URL}board-game/`

export function GamesPage() {
  const { t } = useLang()
  useDocumentTitle('Board game')
  const frame = useRef<HTMLIFrameElement>(null)

  // Full screen keeps the player on this page; only browsers without the Fullscreen API on
  // elements (iPhone Safari) fall back to opening the game in a new tab.
  function openFullscreen() {
    const el = frame.current
    if (el?.requestFullscreen) {
      el.requestFullscreen().catch(() => window.open(GAME_URL, '_blank', 'noopener'))
    } else {
      window.open(GAME_URL, '_blank', 'noopener')
    }
  }

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold md:text-4xl">Board game</h1>
          <p className="mt-2 text-muted">
            {t('Cờ caro và Tiến lên — chơi với máy hoặc cùng bạn bè.')}
          </p>
        </div>
        <button type="button" onClick={openFullscreen} className="btn-ghost text-sm font-semibold">
          {t('⛶ Toàn màn hình')}
        </button>
      </header>
      <iframe
        ref={frame}
        src={GAME_URL}
        title="Board game"
        allow="fullscreen"
        loading="lazy"
        className="h-[calc(100dvh-10rem)] min-h-[32rem] w-full rounded-2xl border border-line bg-surface"
      />
    </section>
  )
}
