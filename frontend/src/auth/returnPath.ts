/** Where to go after the OAuth round trip (the provider only returns to /auth/callback). */
const RETURN_KEY = 'auth:return-to'
const FALLBACK = '/dashboard'

/**
 * The board games are a separate static site served under this path, outside this app's router,
 * so going back to a game needs a full page load.
 */
const GAME_PREFIX = '/blog-l2m/board-game/'

/** A path on this site, or null: no absolute URL, no protocol-relative "//", no backslashes. */
export function safeReturnPath(path: string | null | undefined): string | null {
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return null
  try {
    // The URL parser drops tabs and newlines, so "/\t/evil.example" would become "//evil.example".
    const probe = 'https://same-site.invalid'
    if (new URL(path, probe).origin !== probe) return null
  } catch {
    return null
  }
  return path
}

export function isGamePath(path: string) {
  return path.startsWith(GAME_PREFIX)
}

export function rememberReturnPath(path: string) {
  sessionStorage.setItem(RETURN_KEY, path)
}

export function takeReturnPath() {
  const path = sessionStorage.getItem(RETURN_KEY)
  sessionStorage.removeItem(RETURN_KEY)
  // Only same-site paths; never an absolute URL from storage.
  return safeReturnPath(path) ?? FALLBACK
}

/** The return path from a `?next=` query, as the board games pass it to /login. */
export function nextFromSearch(search: string) {
  return safeReturnPath(new URLSearchParams(search).get('next'))
}
