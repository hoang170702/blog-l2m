import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { GamesPage } from './GamesPage'

describe('GamesPage', () => {
  it('embeds the board game from the same origin under board-game/', () => {
    const { container } = render(<GamesPage />)
    const frame = container.querySelector('iframe')
    expect(frame?.getAttribute('src')).toMatch(/board-game\/$/)
    expect(frame).toHaveAttribute('allow', 'fullscreen')
  })

  it('offers a full-screen link to the same URL that opens in a new tab', () => {
    const { container } = render(<GamesPage />)
    const frame = container.querySelector('iframe')
    const link = screen.getByRole('link', { name: 'Mở toàn màn hình ↗' })
    expect(link).toHaveAttribute('href', frame?.getAttribute('src'))
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener')
  })
})
