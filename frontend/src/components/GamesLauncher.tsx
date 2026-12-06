import { Link, useLocation } from 'react-router'
import { useLang } from '../lib/i18n'
import { requestGamesFullscreen } from './GamesOverlay'

/** Floating board game button, bottom-left so it never covers the chat dock on the right. */
export function GamesLauncher() {
  const { t } = useLang()
  const { pathname } = useLocation()
  if (pathname === '/games') return null
  return (
    <Link
      to="/games"
      onClick={requestGamesFullscreen}
      aria-label={t('Mở board game')}
      title={t('Mở board game')}
      className="btn-primary fixed bottom-4 left-4 z-30 grid h-14 w-14 place-items-center rounded-full p-0 text-2xl shadow-glow sm:bottom-6 sm:left-6"
    >
      🎲
    </Link>
  )
}
