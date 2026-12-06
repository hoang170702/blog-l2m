import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GamesPage } from './GamesPage'

afterEach(() => vi.restoreAllMocks())

describe('GamesPage', () => {
  it('embeds the board game from the same origin under board-game/', () => {
    const { container } = render(<GamesPage />)
    const frame = container.querySelector('iframe')
    expect(frame?.getAttribute('src')).toMatch(/board-game\/$/)
    expect(frame).toHaveAttribute('allow', 'fullscreen')
  })

  it('makes the frame full screen in place instead of opening a new page', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const request = vi.fn().mockResolvedValue(undefined)
    HTMLIFrameElement.prototype.requestFullscreen = request
    render(<GamesPage />)
    fireEvent.click(screen.getByRole('button', { name: '⛶ Toàn màn hình' }))
    expect(request).toHaveBeenCalledTimes(1)
    expect(open).not.toHaveBeenCalled()
  })

  it('falls back to a new tab when the browser cannot make the frame full screen', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    // @ts-expect-error simulate a browser without the element Fullscreen API
    HTMLIFrameElement.prototype.requestFullscreen = undefined
    const { container } = render(<GamesPage />)
    fireEvent.click(screen.getByRole('button', { name: '⛶ Toàn màn hình' }))
    expect(open).toHaveBeenCalledWith(
      container.querySelector('iframe')?.getAttribute('src'),
      '_blank',
      'noopener',
    )
  })
})
