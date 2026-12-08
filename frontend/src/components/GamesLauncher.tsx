import { useLocation } from 'react-router'
import { useLang } from '../lib/i18n'
import { GamesIcon } from './GamesIcon'
import { GAME_URL } from './games'

/**
 * Floating board game button, bottom-left so it never covers the chat dock on the right.
 * Shown only on the blog home page; the header icons stay on every page.
 */
export function GamesLauncher() {
  const { t } = useLang()
  const { pathname } = useLocation()
  if (pathname !== '/') return null
  return (
    <a
      href={GAME_URL}
      target="_blank"
      rel="noopener"
      aria-label={t('Mở board game')}
      title={t('Mở board game')}
      className="btn-primary fixed bottom-4 left-4 z-30 grid h-14 w-14 place-items-center rounded-full p-0 text-2xl shadow-glow sm:bottom-6 sm:left-6"
    >
      <GamesIcon size={40} />
    </a>
  )
}
