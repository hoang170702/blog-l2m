import { useLang } from '../lib/i18n'
import { useDocumentTitle } from '../lib/useDocumentTitle'

// The board game is a static export copied to public/board-game by scripts/sync-board-game.mjs.
// Same origin, so the iframe needs no CSP change.
const GAME_URL = `${import.meta.env.BASE_URL}board-game/`

export function GamesPage() {
  const { t } = useLang()
  useDocumentTitle('Board game')
  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-3xl font-extrabold md:text-4xl">Board game</h1>
        <p className="mt-2 text-muted">
          {t('Cờ caro và Tiến lên — chơi với máy hoặc cùng bạn bè.')}
        </p>
      </header>
      <iframe
        src={GAME_URL}
        title="Board game"
        allow="fullscreen"
        loading="lazy"
        className="h-[calc(100dvh-10rem)] min-h-[32rem] w-full rounded-2xl border border-line bg-surface"
      />
      <a
        href={GAME_URL}
        target="_blank"
        rel="noopener"
        className="self-start text-sm font-semibold text-primary transition hover:text-primary-hover"
      >
        {t('Mở toàn màn hình ↗')}
      </a>
    </section>
  )
}
