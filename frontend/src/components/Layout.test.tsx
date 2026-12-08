import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { App } from '../App'
import { renderWithProviders } from '../test/render'

// Layout renders the chat dock and the auth state, so mock the same services as App.test.tsx.
vi.mock('../api/endpoints', async () => ({
  chatApi: (await import('../test/chat')).chatApiMock,
  publicApi: {
    posts: vi.fn().mockResolvedValue({ items: [], page: 1, total: 0, limit: 10 }),
  },
  authApi: { currentUser: vi.fn().mockResolvedValue(null) },
}))
vi.mock('../lib/supabase', async () => ({
  RSS_URL: 'https://db.example/functions/v1/feed/rss.xml',
  supabase: {
    ...(await import('../test/chat')).realtimeMock,
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
  },
}))

describe('Layout board game entry', () => {
  it('opens the game page in a new tab from the header icons and the floating button', async () => {
    renderWithProviders(<App />, { route: '/' })
    const header = await screen.findAllByRole('link', { name: 'Board game' })
    expect(header).toHaveLength(2)
    const floating = await screen.findByRole('link', { name: 'Mở board game' })
    for (const link of [...header, floating]) {
      expect(link.getAttribute('href')).toMatch(/board-game\/$/)
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener')
    }
    expect(document.querySelector('iframe')).toBeNull()
  })

  it('shows the floating button only on the home page', async () => {
    renderWithProviders(<App />, { route: '/' })
    expect(await screen.findByRole('link', { name: 'Mở board game' })).toBeInTheDocument()
  })

  it.each(['/posts/some-slug', '/following', '/search'])(
    'hides the floating button on %s but keeps the header icons',
    async (route) => {
      renderWithProviders(<App />, { route })
      const header = await screen.findAllByRole('link', { name: 'Board game' })
      expect(header).toHaveLength(2)
      expect(screen.queryByRole('link', { name: 'Mở board game' })).toBeNull()
    },
  )

  it('sends old /games links to the game page', async () => {
    const replace = vi.fn()
    vi.stubGlobal('location', { ...window.location, replace })
    renderWithProviders(<App />, { route: '/games' })
    await waitFor(() => expect(replace).toHaveBeenCalledTimes(1))
    expect(replace.mock.calls[0][0]).toMatch(/board-game\/$/)
    vi.unstubAllGlobals()
  })
})
