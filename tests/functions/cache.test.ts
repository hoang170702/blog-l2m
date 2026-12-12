import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { cacheKeyFor, serveCached, type EdgeCache } from '../../functions/img/[[path]].ts'

/** A fake of caches.default: entries are keyed by URL, values are copies of the stored response. */
function fakeCache(options: { matchThrows?: boolean } = {}) {
  const entries = new Map<string, { status: number; headers: [string, string][]; body: string }>()
  const puts: string[] = []
  const pending: Promise<unknown>[] = []
  const cache: EdgeCache = {
    async match(key) {
      if (options.matchThrows) throw new Error('cache down')
      const e = entries.get(key.url)
      return e ? new Response(e.body, { status: e.status, headers: e.headers }) : undefined
    },
    async put(key, response) {
      puts.push(key.url)
      entries.set(key.url, {
        status: response.status,
        headers: [...response.headers.entries()],
        body: await response.text(),
      })
    },
  }
  const waitUntil = (p: Promise<unknown>) => pending.push(p)
  return { cache, entries, puts, waitUntil, settle: () => Promise.all(pending) }
}

const IMAGE = [`image/webp`, 'bytes-of-the-image']
const imageRun =
  (calls: { n: number }, status = 200) =>
  async () => {
    calls.n++
    if (status !== 200) return new Response('nope', { status })
    return new Response(IMAGE[1], {
      status: 200,
      headers: {
        'content-type': IMAGE[0],
        etag: '"v1"',
        'cache-control': 'public, max-age=31536000, immutable',
      },
    })
  }

describe('edge cache for /img', () => {
  it('misses once, stores the 200 in the background, then serves the next request from the cache', async () => {
    const f = fakeCache()
    const calls = { n: 0 }
    const req = new Request('https://blog.test/img/a/b.webp')
    const first = await serveCached(req, ['a', 'b.webp'], imageRun(calls), {
      cache: f.cache,
      waitUntil: f.waitUntil,
    })
    assert.equal(first.status, 200)
    assert.equal(await first.text(), IMAGE[1])
    await f.settle()
    assert.equal(f.puts.length, 1)

    const second = await serveCached(
      new Request('https://blog.test/img/a/b.webp'),
      ['a', 'b.webp'],
      imageRun(calls),
      { cache: f.cache, waitUntil: f.waitUntil },
    )
    assert.equal(second.status, 200)
    assert.equal(second.headers.get('etag'), '"v1"')
    assert.equal(second.headers.get('cache-control'), 'public, max-age=31536000, immutable')
    assert.equal(await second.text(), IMAGE[1])
    assert.equal(calls.n, 1, 'the origin ran once')
  })

  it('keys on the path only: the query string and other headers do not create new entries', async () => {
    const f = fakeCache()
    const calls = { n: 0 }
    await serveCached(
      new Request('https://blog.test/img/a/b.webp?v=1'),
      ['a', 'b.webp'],
      imageRun(calls),
      { cache: f.cache, waitUntil: f.waitUntil },
    )
    await f.settle()
    const other = await serveCached(
      new Request('https://blog.test/img/a/b.webp?utm=x&v=2', {
        headers: { 'accept-language': 'vi', cookie: 'sid=1' },
      }),
      ['a', 'b.webp'],
      imageRun(calls),
      { cache: f.cache, waitUntil: f.waitUntil },
    )
    assert.equal(other.status, 200)
    assert.equal(calls.n, 1)
    assert.equal(
      cacheKeyFor(new Request('https://blog.test/img/a/b.webp?x=1'), ['a', 'b.webp']).url,
      'https://blog.test/__img-cache/a/b.webp',
    )
  })

  it('never stores errors, and a 404 goes to the origin every time', async () => {
    const f = fakeCache()
    const calls = { n: 0 }
    const a = await serveCached(
      new Request('https://blog.test/img/x'),
      ['x'],
      imageRun(calls, 404),
      { cache: f.cache, waitUntil: f.waitUntil },
    )
    const b = await serveCached(
      new Request('https://blog.test/img/x'),
      ['x'],
      imageRun(calls, 404),
      { cache: f.cache, waitUntil: f.waitUntil },
    )
    await f.settle()
    assert.equal(a.status, 404)
    assert.equal(b.status, 404)
    assert.equal(calls.n, 2)
    assert.equal(f.puts.length, 0)
  })

  it('answers a conditional GET from the cached ETag with 304', async () => {
    const f = fakeCache()
    const calls = { n: 0 }
    await serveCached(
      new Request('https://blog.test/img/a/b.webp'),
      ['a', 'b.webp'],
      imageRun(calls),
      { cache: f.cache, waitUntil: f.waitUntil },
    )
    await f.settle()
    const again = await serveCached(
      new Request('https://blog.test/img/a/b.webp', { headers: { 'if-none-match': '"v1"' } }),
      ['a', 'b.webp'],
      imageRun(calls),
      { cache: f.cache, waitUntil: f.waitUntil },
    )
    assert.equal(again.status, 304)
    assert.equal(calls.n, 1)
  })

  it('bypasses the cache for HEAD requests', async () => {
    const f = fakeCache()
    const calls = { n: 0 }
    await serveCached(
      new Request('https://blog.test/img/a/b.webp', { method: 'HEAD' }),
      ['a', 'b.webp'],
      imageRun(calls),
      { cache: f.cache, waitUntil: f.waitUntil },
    )
    await f.settle()
    assert.equal(f.puts.length, 0)
    assert.equal(calls.n, 1)
  })

  it('falls through to the origin when there is no Cache API (local dev) or the cache throws', async () => {
    const calls = { n: 0 }
    const none = await serveCached(
      new Request('https://blog.test/img/a/b.webp'),
      ['a', 'b.webp'],
      imageRun(calls),
      { cache: null },
    )
    assert.equal(none.status, 200)
    const broken = fakeCache({ matchThrows: true })
    const after = await serveCached(
      new Request('https://blog.test/img/a/b.webp'),
      ['a', 'b.webp'],
      imageRun(calls),
      { cache: broken.cache, waitUntil: broken.waitUntil },
    )
    assert.equal(after.status, 200)
    assert.equal(calls.n, 2)
  })
})
