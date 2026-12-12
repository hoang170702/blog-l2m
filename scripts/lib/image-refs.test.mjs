import { test } from 'node:test'
import assert from 'node:assert/strict'
import { supabasePaths } from './image-refs.mjs'

test('keeps legacy Supabase paths and drops r2/gd refs, nulls and empty strings', () => {
  const paths = supabasePaths(['u1/a.webp', 'r2:u1/b.webp', 'gd:drive-1', null, '', undefined, 'u2/c.jpg'])
  assert.deepEqual([...paths].sort(), ['u1/a.webp', 'u2/c.jpg'])
})

test('never treats an r2 or gd value as a bucket object name', () => {
  const paths = supabasePaths(['r2:u1/b.webp', 'gd:u1/b.webp'])
  assert.equal(paths.has('u1/b.webp'), false)
  assert.equal(paths.size, 0)
})
