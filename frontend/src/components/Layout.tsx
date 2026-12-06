import { useCallback, useState, type FormEvent } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { RSS_URL } from '../lib/supabase'
import { Brand } from './Brand'
import { ChatDock } from './chat/ChatDock'
import { GamesLauncher } from './GamesLauncher'
import { GamesOverlay, requestGamesFullscreen } from './GamesOverlay'
import { LanguageToggle } from './LanguageToggle'
import { ThemeToggle } from './ThemeToggle'
import { UserMenu } from './UserMenu'
import { useLang } from '../lib/i18n'

const year = new Date().getFullYear()

/** The board game entry: the desktop nav and the small-screen toolbar both link to it. */
function GamesLink({
  className,
}: {
  className: string | ((state: { isActive: boolean }) => string)
}) {
  return (
    <NavLink
      to="/games"
      onClick={requestGamesFullscreen}
      aria-label="Board game"
      title="Board game"
      className={className}
    >
      🎲
    </NavLink>
  )
}

export function Layout() {
  const navigate = useNavigate()
  const { pathname, key } = useLocation()
  const { user } = useAuth()
  // Back to where the game was opened from; a direct visit to /games returns home.
  const closeGames = useCallback(() => {
    if (key !== 'default') navigate(-1)
    else navigate('/', { replace: true })
  }, [key, navigate])
  const [q, setQ] = useState('')
  const { t } = useLang()

  function onSearch(event: FormEvent) {
    event.preventDefault()
    if (q.trim()) navigate(`/search?q=${encodeURIComponent(q.trim())}`)
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-line/70 bg-canvas/80 backdrop-blur-md">
        {/* Below lg the search box is its own full-width row on purpose (UI review row 2). */}
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
          <Link to="/" aria-label={t('L2M Blog — trang chủ')}>
            <Brand />
          </Link>
          <nav className="hidden items-center gap-1 text-sm font-semibold sm:flex">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `rounded-full px-3 py-1.5 transition ${isActive ? 'bg-primary/10 text-primary-dark' : 'text-muted hover:text-ink'}`
              }
            >
              {t('Trang chủ')}
            </NavLink>
            <GamesLink
              className={({ isActive }) =>
                `rounded-full px-3 py-1.5 transition ${isActive ? 'bg-primary/10 text-primary-dark' : 'text-muted hover:text-ink'}`
              }
            />
            {user && (
              <NavLink
                to="/following"
                className={({ isActive }) =>
                  `rounded-full px-3 py-1.5 transition ${isActive ? 'bg-primary/10 text-primary-dark' : 'text-muted hover:text-ink'}`
                }
              >
                {t('Đang theo dõi')}
              </NavLink>
            )}
          </nav>
          <div className="order-2 ml-auto flex items-center gap-2 lg:order-3 lg:ml-0">
            <Link
              to={user ? '/write' : '/login'}
              className={`btn-primary py-2 ${user ? '' : 'hidden sm:inline-flex'}`}
            >
              ✍️ <span className="hidden sm:inline">{t('Viết bài')}</span>
            </Link>
            {/* Below sm the desktop nav is hidden, so the games entry sits next to the theme toggle. */}
            <GamesLink className="btn-ghost h-10 w-10 p-0 text-base sm:hidden" />
            <LanguageToggle />

            <ThemeToggle />
            <UserMenu />
          </div>
          <form
            onSubmit={onSearch}
            role="search"
            className="order-3 w-full lg:order-2 lg:ml-auto lg:w-64"
          >
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('Tìm bài viết…')}
              aria-label={t('Tìm bài viết')}
              className="input rounded-full py-2 text-sm"
            />
          </form>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <Outlet />
      </main>

      <GamesLauncher />
      <ChatDock />
      {pathname === '/games' && <GamesOverlay onClose={closeGames} />}
      <footer className="border-t border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-sm text-muted sm:px-6">
          <Brand compact />
          <span>
            © {year} · {t('Viết, lưu giữ và chia sẻ')} ·{' '}
            <a href={RSS_URL} className="font-semibold transition hover:text-primary">
              RSS
            </a>
          </span>
        </div>
      </footer>
    </div>
  )
}
