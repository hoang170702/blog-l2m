import { afterEach, describe, expect, it } from 'vitest'
import {
  isGamePath,
  nextFromSearch,
  rememberReturnPath,
  safeReturnPath,
  takeReturnPath,
} from './returnPath'

describe('safeReturnPath', () => {
  it('keeps paths on this site', () => {
    expect(safeReturnPath('/dashboard')).toBe('/dashboard')
    expect(safeReturnPath('/blog-l2m/board-game/games/cau-ca/?x=1')).toBe(
      '/blog-l2m/board-game/games/cau-ca/?x=1',
    )
  })

  it('refuses anything that could leave the site', () => {
    for (const bad of [
      'https://evil.example/',
      '//evil.example/x',
      '/\\evil.example',
      '/\t/evil.example',
      '/\n/evil.example',
      'javascript:alert(1)',
      'dashboard',
      '',
      null,
      undefined,
    ]) {
      expect(safeReturnPath(bad)).toBeNull()
    }
  })
})

describe('nextFromSearch', () => {
  it('reads ?next= as the board games send it', () => {
    expect(nextFromSearch('?next=%2Fblog-l2m%2Fboard-game%2Fgames%2Fcau-ca%2F')).toBe(
      '/blog-l2m/board-game/games/cau-ca/',
    )
    expect(nextFromSearch('?next=https%3A%2F%2Fevil.example')).toBeNull()
    expect(nextFromSearch('')).toBeNull()
  })
})

describe('isGamePath', () => {
  it('tells the board game pages apart from the blog', () => {
    expect(isGamePath('/blog-l2m/board-game/games/chess/')).toBe(true)
    expect(isGamePath('/dashboard')).toBe(false)
    expect(isGamePath('/blog-l2m/board-gamex')).toBe(false)
  })
})

describe('takeReturnPath', () => {
  afterEach(() => sessionStorage.clear())

  it('returns the remembered game page once', () => {
    rememberReturnPath('/blog-l2m/board-game/games/cau-ca/')
    expect(takeReturnPath()).toBe('/blog-l2m/board-game/games/cau-ca/')
    expect(takeReturnPath()).toBe('/dashboard')
  })

  it('falls back to the dashboard for a foreign address', () => {
    rememberReturnPath('//evil.example')
    expect(takeReturnPath()).toBe('/dashboard')
  })
})
