import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { handleUpload, type UploadDeps } from '../../functions/api/images/upload.ts'
import { handleImage } from '../../functions/img/[[path]].ts'
import { HttpError, type R2Like } from '../../functions/_shared/images.ts'
import type { UploadTarget } from '../../functions/_shared/supabase.ts'
import type { DriveClient } from '../../functions/_shared/drive.ts'

const USER = '11111111-1111-4111-8111-111111111111'
const UUID = '0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e6f'
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])

/** In-memory stand-in for the R2 binding. */
function fakeBucket() {
  const objects = new Map<
    string,
    { value: Uint8Array; contentType?: string; cacheControl?: string }
  >()
  const bucket: R2Like = {
    async put(key, value, options) {
      const data = value instanceof Uint8Array ? value : new Uint8Array(value)
      objects.set(key, {
        value: data,
        contentType: options?.httpMetadata?.contentType,
        cacheControl: options?.httpMetadata?.cacheControl,
      })
      return {}
    },
    async get(key) {
      const object = objects.get(key)
      if (!object) return null
      return {
        body: new Response(object.value).body,
        httpEtag: `"etag-${key.length}"`,
        httpMetadata: { contentType: object.contentType },
      }
    },
  }
  return { bucket, objects }
}

function deps(overrides: Partial<UploadDeps> = {}): UploadDeps & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    verify: async (token) => {
      calls.push(`verify:${token}`)
      if (token !== 'good-token') throw new HttpError(401, 'Phiên đăng nhập không hợp lệ.')
      return USER
    },
    target: async () => {
      calls.push('target')
      return 'r2'
    },
    reserve: async (_token, key) => {
      calls.push(`reserve:${key}`)
    },
    recordDrive: async (_token, key, fileId, contentType) => {
      calls.push(`record:${key}:${fileId}:${contentType}`)
    },
    drive: null,
    hasR2: true,
    uuid: () => UUID,
    ...overrides,
  }
}

/** A Drive stand-in that remembers what it stored, so describe() and remove() behave like Drive. */
function driveClient(fileId = 'drivefile001', onUpload?: (f: unknown) => void) {
  const stored = new Map<string, { name: string; ownerId: string }>()
  const removed: string[] = []
  const client: DriveClient & { removed: string[] } = {
    removed,
    upload: async (file) => {
      onUpload?.(file)
      stored.set(fileId, { name: file.name, ownerId: file.ownerId })
      return fileId
    },
    download: async () => new Response('x'),
    describe: async (id) => stored.get(id) ?? null,
    remove: async (id) => {
      removed.push(id)
      stored.delete(id)
    },
  }
  return client
}

const upload = (init: { token?: string; type?: string; body?: BodyInit; length?: string } = {}) => {
  const headers: Record<string, string> = {}
  if (init.token !== undefined) headers.authorization = `Bearer ${init.token}`
  if (init.type !== undefined) headers['content-type'] = init.type
  if (init.length !== undefined) headers['content-length'] = init.length
  return new Request('https://blog.test/api/images/upload', {
    method: 'POST',
    headers,
    body: init.body ?? JPEG,
  })
}

describe('POST /api/images/upload: authentication and rules', () => {
  it('answers 401 without a token and never asks Supabase', async () => {
    const d = deps()
    const response = await handleUpload(
      upload({ type: 'image/jpeg' }),
      { IMAGES: fakeBucket().bucket },
      d,
    )
    assert.equal(response.status, 401)
    assert.deepEqual(d.calls, [])
  })

  it('answers 401 for a token Supabase rejects', async () => {
    const response = await handleUpload(
      upload({ token: 'garbage', type: 'image/jpeg' }),
      { IMAGES: fakeBucket().bucket },
      deps(),
    )
    assert.equal(response.status, 401)
    assert.equal((await response.json()).error, 'Phiên đăng nhập không hợp lệ.')
  })

  it('answers 415 for a type outside the four images', async () => {
    const response = await handleUpload(
      upload({ token: 'good-token', type: 'image/svg+xml', body: '<svg/>' }),
      { IMAGES: fakeBucket().bucket },
      deps(),
    )
    assert.equal(response.status, 415)
  })

  it('answers 415 when the bytes are not the declared image', async () => {
    const response = await handleUpload(
      upload({ token: 'good-token', type: 'image/png', body: '<html>not png</html>' }),
      { IMAGES: fakeBucket().bucket },
      deps(),
    )
    assert.equal(response.status, 415)
  })

  it('answers 413 from the declared length before reading the body', async () => {
    const d = deps()
    const response = await handleUpload(
      upload({ token: 'good-token', type: 'image/jpeg', length: String(3 * 1024 * 1024) }),
      { IMAGES: fakeBucket().bucket },
      d,
    )
    assert.equal(response.status, 413)
    assert.deepEqual(d.calls, ['verify:good-token', 'target'])
  })

  it('answers 413 for a body over 2 MiB with no declared length', async () => {
    const big = new Uint8Array(2 * 1024 * 1024 + 1)
    big.set(JPEG.subarray(0, 4))
    const response = await handleUpload(
      upload({ token: 'good-token', type: 'image/jpeg', body: big }),
      { IMAGES: fakeBucket().bucket },
      deps(),
    )
    assert.equal(response.status, 413)
  })
})

describe('POST /api/images/upload: the target is read on the server', () => {
  it('answers 409 when the target is supabase, so the browser uploads directly', async () => {
    const d = deps({ target: async () => 'supabase' })
    const response = await handleUpload(
      upload({ token: 'good-token', type: 'image/jpeg' }),
      { IMAGES: fakeBucket().bucket },
      d,
    )
    assert.equal(response.status, 409)
    assert.equal(
      d.calls.some((c) => c.startsWith('reserve')),
      false,
    )
  })

  it('answers 503 for the r2 target without the R2 binding', async () => {
    const response = await handleUpload(
      upload({ token: 'good-token', type: 'image/jpeg' }),
      {},
      deps({ hasR2: false }),
    )
    assert.equal(response.status, 503)
  })

  it('answers 503 for the drive target when Drive is not configured, before storing anything', async () => {
    const d = deps({ target: async () => 'drive', drive: null })
    const response = await handleUpload(upload({ token: 'good-token', type: 'image/jpeg' }), {}, d)
    assert.equal(response.status, 503)
    assert.match(((await response.json()) as { error: string }).error, /GDRIVE_/)
    assert.equal(
      d.calls.some((c) => c.startsWith('reserve')),
      false,
    )
  })

  it('treats an unreadable target as supabase (409)', async () => {
    const response = await handleUpload(
      upload({ token: 'good-token', type: 'image/jpeg' }),
      { IMAGES: fakeBucket().bucket },
      deps({ target: async (): Promise<UploadTarget> => 'supabase' }),
    )
    assert.equal(response.status, 409)
  })
})

describe('POST /api/images/upload: r2 target', () => {
  it('stores under a server-made key, returns the r2 ref, and counts the upload before storing', async () => {
    const d = deps({ target: async () => 'r2' })
    const { bucket, objects } = fakeBucket()
    const response = await handleUpload(
      upload({ token: 'good-token', type: 'image/jpeg' }),
      { IMAGES: bucket },
      d,
    )
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { ref: `r2:${USER}/${UUID}.jpg` })
    const stored = objects.get(`${USER}/${UUID}.jpg`)
    assert.ok(stored)
    assert.equal(stored.contentType, 'image/jpeg')
    assert.match(stored.cacheControl ?? '', /immutable/)
    assert.deepEqual(d.calls, ['verify:good-token', `reserve:${USER}/${UUID}.jpg`])
  })

  it('answers 429 when the hourly quota is used up and stores nothing', async () => {
    const d = deps({
      target: async () => 'r2',
      reserve: async () => {
        throw new HttpError(429, 'Bạn đã tải quá 30 ảnh trong một giờ, thử lại sau.')
      },
    })
    const { bucket, objects } = fakeBucket()
    const response = await handleUpload(
      upload({ token: 'good-token', type: 'image/jpeg' }),
      { IMAGES: bucket },
      d,
    )
    assert.equal(response.status, 429)
    assert.equal(objects.size, 0)
  })
})

describe('POST /api/images/upload: drive target', () => {
  it('uploads to Drive, records the file for the owner, and returns the gd ref', async () => {
    let sent: { name: string; contentType: string; ownerId: string } | null = null
    const d = deps({
      target: async () => 'drive',
      drive: driveClient('drivefile001', (f) => (sent = f as typeof sent)),
    })
    const response = await handleUpload(upload({ token: 'good-token', type: 'image/jpeg' }), {}, d)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { ref: 'gd:drivefile001' })
    assert.deepEqual(sent, {
      name: `${USER}/${UUID}.jpg`,
      contentType: 'image/jpeg',
      bytes: sent && (sent as { bytes: Uint8Array }).bytes,
      ownerId: USER,
    })
    assert.ok(d.calls.includes(`record:${USER}/${UUID}.jpg:drivefile001:image/jpeg`))
  })

  it('answers 429 for a quota hit before any Drive upload', async () => {
    let uploaded = false
    const d = deps({
      target: async () => 'drive',
      drive: driveClient('x', () => (uploaded = true)),
      reserve: async () => {
        throw new HttpError(429, 'Bạn đã tải quá 30 ảnh trong một giờ, thử lại sau.')
      },
    })
    const response = await handleUpload(upload({ token: 'good-token', type: 'image/jpeg' }), {}, d)
    assert.equal(response.status, 429)
    assert.equal(uploaded, false)
  })

  it('answers 500 and records nothing when the Drive upload fails', async () => {
    const d = deps({
      target: async () => 'drive',
      drive: {
        upload: async () => {
          throw new Error('Drive upload answered 500')
        },
        download: async () => new Response(''),
        describe: async () => null,
        remove: async () => {},
      },
    })
    const response = await handleUpload(upload({ token: 'good-token', type: 'image/jpeg' }), {}, d)
    assert.equal(response.status, 500)
    assert.equal(
      d.calls.some((c) => c.startsWith('record:')),
      false,
    )
  })
})

describe('GET /img/<key> (R2)', () => {
  const key = `${USER}/${UUID}.jpg`

  it('streams a stored image with its type, immutable caching and an ETag', async () => {
    const { bucket } = fakeBucket()
    await bucket.put(key, JPEG, { httpMetadata: { contentType: 'image/jpeg', cacheControl: 'x' } })
    const response = await handleImage(
      new Request(`https://blog.test/img/${key}`),
      { IMAGES: bucket },
      [USER, `${UUID}.jpg`],
      noDrive(),
    )
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'image/jpeg')
    assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable')
    assert.ok(response.headers.get('etag'))
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), JPEG)
  })

  it('answers 304 when the ETag matches', async () => {
    const { bucket } = fakeBucket()
    await bucket.put(key, JPEG, { httpMetadata: { contentType: 'image/jpeg' } })
    const first = await handleImage(
      new Request(`https://blog.test/img/${key}`),
      { IMAGES: bucket },
      [USER, `${UUID}.jpg`],
      noDrive(),
    )
    const etag = first.headers.get('etag') ?? ''
    const again = await handleImage(
      new Request(`https://blog.test/img/${key}`, { headers: { 'if-none-match': etag } }),
      { IMAGES: bucket },
      [USER, `${UUID}.jpg`],
      noDrive(),
    )
    assert.equal(again.status, 304)
  })

  it('answers 404 for a missing key and 400 for path tricks and listings', async () => {
    const { bucket } = fakeBucket()
    const request = new Request('https://blog.test/img/x')
    assert.equal(
      (await handleImage(request, { IMAGES: bucket }, [USER, `${UUID}.jpg`], noDrive())).status,
      404,
    )
    assert.equal(
      (await handleImage(request, { IMAGES: bucket }, ['..', 'x'], noDrive())).status,
      400,
    )
    assert.equal((await handleImage(request, { IMAGES: bucket }, [], noDrive())).status, 400)
  })
})

function noDrive() {
  return { driveContentType: async () => null, drive: null }
}
