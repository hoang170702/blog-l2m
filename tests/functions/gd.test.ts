import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { handleImage } from '../../functions/img/[[path]].ts'
import type { DriveClient } from '../../functions/_shared/drive.ts'

const ID = 'drivefile001'

function drive(status = 200): DriveClient & { downloads: string[] } {
  const downloads: string[] = []
  return {
    downloads,
    upload: async () => ID,
    download: async (fileId) => {
      downloads.push(fileId)
      if (status !== 200) return new Response('nope', { status })
      return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), { status: 200 })
    },
  }
}

const lookup = (known: Record<string, string>) => async (fileId: string) => known[fileId] ?? null

describe('GET /img/gd/<file id>', () => {
  it('serves a recorded file with its stored type, immutable caching, an ETag and nosniff', async () => {
    const d = drive()
    const response = await handleImage(
      new Request(`https://blog.test/img/gd/${ID}`),
      {},
      ['gd', ID],
      {
        driveContentType: lookup({ [ID]: 'image/webp' }),
        drive: d,
      },
    )
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'image/webp')
    assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable')
    assert.equal(response.headers.get('etag'), `"gd-${ID}"`)
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
    assert.deepEqual(d.downloads, [ID])
    assert.deepEqual(
      new Uint8Array(await response.arrayBuffer()),
      new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
    )
  })

  it('answers 404 for an id that was never recorded, without calling Drive', async () => {
    const d = drive()
    const response = await handleImage(
      new Request(`https://blog.test/img/gd/${ID}`),
      {},
      ['gd', ID],
      { driveContentType: lookup({}), drive: d },
    )
    assert.equal(response.status, 404)
    assert.deepEqual(d.downloads, [])
  })

  it('answers 400 for an id outside the Drive id format', async () => {
    for (const bad of ['short', '../../etc/passwd', 'has space here', 'a'.repeat(201)]) {
      const response = await handleImage(
        new Request('https://blog.test/img/gd/x'),
        {},
        ['gd', bad],
        { driveContentType: lookup({}), drive: drive() },
      )
      assert.equal(response.status, 400, bad)
    }
    const extra = await handleImage(
      new Request('https://blog.test/img/gd/a/b'),
      {},
      ['gd', ID, 'extra'],
      { driveContentType: lookup({ [ID]: 'image/png' }), drive: drive() },
    )
    assert.equal(extra.status, 400)
  })

  it('answers 503 when Drive is not configured', async () => {
    const response = await handleImage(
      new Request(`https://blog.test/img/gd/${ID}`),
      {},
      ['gd', ID],
      { driveContentType: lookup({ [ID]: 'image/png' }), drive: null },
    )
    assert.equal(response.status, 503)
  })

  it('answers 304 when the ETag matches', async () => {
    const response = await handleImage(
      new Request(`https://blog.test/img/gd/${ID}`, { headers: { 'if-none-match': `"gd-${ID}"` } }),
      {},
      ['gd', ID],
      {
        driveContentType: lookup({ [ID]: 'image/gif' }),
        drive: drive(),
      },
    )
    assert.equal(response.status, 304)
  })

  it('answers 404 when Drive no longer has the file, and 502 when Drive fails', async () => {
    const gone = await handleImage(new Request(`https://blog.test/img/gd/${ID}`), {}, ['gd', ID], {
      driveContentType: lookup({ [ID]: 'image/png' }),
      drive: drive(404),
    })
    assert.equal(gone.status, 404)
    const failing = await handleImage(
      new Request(`https://blog.test/img/gd/${ID}`),
      {},
      ['gd', ID],
      { driveContentType: lookup({ [ID]: 'image/png' }), drive: drive(500) },
    )
    assert.equal(failing.status, 502)
  })
})
