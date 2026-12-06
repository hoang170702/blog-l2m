import { fireEvent, screen, waitFor } from '@testing-library/react'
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
  it('links to /games from the desktop nav and the mobile header', async () => {
    renderWithProviders(<App />, { route: '/' })
    await waitFor(() =>
      expect(screen.getAllByRole('link', { name: 'Board game' }).length).toBeGreaterThan(0),
    )
    const links = screen.getAllByRole('link', { name: 'Board game' })
    expect(links).toHaveLength(2)
    for (const link of links) expect(link).toHaveAttribute('href', '/games')
  })

  it('shows a floating board game button except on the games page', async () => {
    const home = renderWithProviders(<App />, { route: '/' })
    const button = await screen.findByRole('link', { name: 'Mở board game' })
    expect(button).toHaveAttribute('href', '/games')
    home.unmount()
    renderWithProviders(<App />, { route: '/games' })
    await waitFor(() => expect(document.querySelector('iframe')).not.toBeNull())
    expect(screen.queryByRole('link', { name: 'Mở board game' })).toBeNull()
  })

  it('shows /games as a full-window overlay with the board game', async () => {
    renderWithProviders(<App />, { route: '/games' })
    const dialog = await screen.findByRole('dialog', { name: 'Board game' })
    expect(dialog.className).toContain('fixed inset-0')
    expect(dialog.querySelector('iframe')?.getAttribute('src')).toMatch(/board-game\/$/)
  })

  it('asks for browser full screen when the dice is clicked and closes back home', async () => {
    const request = vi.fn().mockResolvedValue(undefined)
    document.documentElement.requestFullscreen = request
    renderWithProviders(<App />, { route: '/' })
    fireEvent.click(await screen.findByRole('link', { name: 'Mở board game' }))
    expect(request).toHaveBeenCalledTimes(1)
    await screen.findByRole('dialog', { name: 'Board game' })
    fireEvent.click(screen.getByRole('button', { name: 'Đóng board game' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Board game' })).toBeNull())
    expect(await screen.findByRole('link', { name: 'Mở board game' })).toBeInTheDocument()
  })
})
