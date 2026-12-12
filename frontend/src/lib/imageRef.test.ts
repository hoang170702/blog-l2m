import { describe, expect, it } from 'vitest'
import { normalizeUploadTarget, parseImageRef } from './imageRef'

describe('parseImageRef', () => {
  it('treats an unprefixed value as a legacy Supabase path', () => {
    expect(parseImageRef('u1/0b8c1a8e.webp')).toEqual({
      kind: 'supabase',
      path: 'u1/0b8c1a8e.webp',
    })
  })

  it('reads r2 and gd references', () => {
    expect(parseImageRef('r2:u1/a.webp')).toEqual({ kind: 'r2', key: 'u1/a.webp' })
    expect(parseImageRef('gd:drive-file-1')).toEqual({ kind: 'gd', fileId: 'drive-file-1' })
  })

  it('returns null for empty values and prefixes with nothing after them', () => {
    expect(parseImageRef(null)).toBeNull()
    expect(parseImageRef(undefined)).toBeNull()
    expect(parseImageRef('')).toBeNull()
    expect(parseImageRef('r2:')).toBeNull()
    expect(parseImageRef('gd:')).toBeNull()
  })
})

describe('normalizeUploadTarget', () => {
  it('accepts the three targets exactly and falls back to supabase for anything else', () => {
    expect(normalizeUploadTarget('r2')).toBe('r2')
    expect(normalizeUploadTarget('drive')).toBe('drive')
    expect(normalizeUploadTarget('supabase')).toBe('supabase')
    expect(normalizeUploadTarget('Drive')).toBe('supabase')
    expect(normalizeUploadTarget('R2')).toBe('supabase')
    expect(normalizeUploadTarget(null)).toBe('supabase')
    expect(normalizeUploadTarget(undefined)).toBe('supabase')
  })
})
