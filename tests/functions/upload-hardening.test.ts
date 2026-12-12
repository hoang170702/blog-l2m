import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { handleUpload, type UploadDeps } from '../../functions/api/images/upload.ts'
import type { DriveClient } from '../../functions/_shared/drive.ts'
import { HttpError, MAX_IMAGE_BYTES, type R2Like } from '../../functions/_shared/images.ts'

const USER = '11111111-1111-4111-8111-111111111111'
const UUID = '0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e6f'
const JPEG_HEAD = [0xff, 0xd8, 0xff, 0xe0]
const r2 = (): R2Like => ({ put: async () => ({}), get: async () => null })

function deps(overrides: Partial<UploadDeps> = {}): UploadDeps & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    verify: async () => USER,
    target: async () => 'drive',
    reserve: async () => {},
    recordDrive: async (_t, key, id) => {
      calls.push(`record:${key}:${id}`)
    },
    drive: null,
    hasR2: true,
    uuid: () => UUID,
    ...overrides,
  }
}

/** A Drive stand-in whose describe() returns whatever the test sets. */
function drive(
  info: { name: string | null; ownerId: string | null } | null,
  record: string[],
): DriveClient {
  return {
    upload: async () => 'drivefile001',
    download: async () => new Response(''),
    describe: async () => info,
    remove: async (id) => {
      record.push(`removed:${id}`)
    },
  }
}

const post = (body: Uint8Array, headers: Record<string, string> = {}) =>
  new Request('https://blog.test/api/images/upload', {
    method: 'POST',
    headers: { authorization: 'Bearer good', 'content-type': 'image/jpeg', ...headers },
    body,
  })

describe('Drive: a file is recorded only after Drive confirms it', () => {
  it('removes the file and records nothing when Drive names it differently', async () => {
    const removed: string[] = []
    const d = deps({ drive: drive({ name: 'someone/else.jpg', ownerId: USER }, removed) })
    const response = await handleUpload(post(new Uint8Array([...JPEG_HEAD, 1, 2])), {}, d)
    assert.equal(response.status, 500)
    assert.deepEqual(removed, ['removed:drivefile001'])
    assert.equal(d.calls.length, 0)
  })

  it('removes the file when Drive shows another owner', async () => {
    const removed: string[] = []
    const d = deps({
      drive: drive({ name: `${USER}/${UUID}.jpg`, ownerId: 'someone-else' }, removed),
    })
    const response = await handleUpload(post(new Uint8Array([...JPEG_HEAD, 1, 2])), {}, d)
    assert.equal(response.status, 500)
    assert.deepEqual(removed, ['removed:drivefile001'])
    assert.equal(d.calls.length, 0)
  })

  it('removes the file when the record call fails, and answers with the error', async () => {
    const removed: string[] = []
    const d = deps({
      drive: drive({ name: `${USER}/${UUID}.jpg`, ownerId: USER }, removed),
      recordDrive: async () => {
        throw new HttpError(409, 'already recorded')
      },
    })
    const response = await handleUpload(post(new Uint8Array([...JPEG_HEAD, 1, 2])), {}, d)
    assert.equal(response.status, 409)
    assert.deepEqual(removed, ['removed:drivefile001'])
  })

  it('returns the gd ref only when Drive matches the reservation', async () => {
    const removed: string[] = []
    const d = deps({ drive: drive({ name: `${USER}/${UUID}.jpg`, ownerId: USER }, removed) })
    const response = await handleUpload(post(new Uint8Array([...JPEG_HEAD, 1, 2])), {}, d)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { ref: 'gd:drivefile001' })
    assert.deepEqual(removed, [])
  })
})

describe('the body is capped even without a Content-Length', () => {
  it('accepts exactly 2 MiB and refuses one byte more, with no length header to rely on', async () => {
    const exact = new Uint8Array(MAX_IMAGE_BYTES)
    exact.set(JPEG_HEAD)
    const ok = await handleUpload(post(exact), { IMAGES: r2() }, deps({ target: async () => 'r2' }))
    assert.equal(ok.status, 200)

    const over = new Uint8Array(MAX_IMAGE_BYTES + 1)
    over.set(JPEG_HEAD)
    const refused = await handleUpload(
      post(over),
      { IMAGES: r2() },
      deps({ target: async () => 'r2' }),
    )
    assert.equal(refused.status, 413)
  })

  it('refuses a body that streams past the cap when the Content-Length lies', async () => {
    const over = new Uint8Array(MAX_IMAGE_BYTES + 10)
    over.set(JPEG_HEAD)
    const response = await handleUpload(
      post(over, { 'content-length': '100' }),
      { IMAGES: r2() },
      deps({ target: async () => 'r2' }),
    )
    assert.equal(response.status, 413)
  })
})
