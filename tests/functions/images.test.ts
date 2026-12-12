import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  bearerToken,
  declaredType,
  isValidKey,
  objectKey,
  refFor,
  sniffType,
} from '../../functions/_shared/images.ts'

const bytes = (...values: number[]) => new Uint8Array(values)
const ascii = (text: string) => new TextEncoder().encode(text)

describe('image type rules', () => {
  it('accepts the four upload types, ignoring parameters and case', () => {
    assert.equal(declaredType('image/webp'), 'image/webp')
    assert.equal(declaredType('Image/JPEG; charset=binary'), 'image/jpeg')
    assert.equal(declaredType('image/gif'), 'image/gif')
    assert.equal(declaredType('image/png'), 'image/png')
  })

  it('refuses everything else, including SVG and HTML', () => {
    for (const type of ['image/svg+xml', 'text/html', '', null, 'application/octet-stream']) {
      assert.equal(declaredType(type), null, String(type))
    }
  })

  it('recognises each type by its first bytes and nothing else', () => {
    const webp = new Uint8Array([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP')])
    assert.equal(sniffType(webp), 'image/webp')
    assert.equal(sniffType(bytes(0xff, 0xd8, 0xff, 0xe0)), 'image/jpeg')
    assert.equal(
      sniffType(new Uint8Array([0x89, ...ascii('PNG'), 0x0d, 0x0a, 0x1a, 0x0a])),
      'image/png',
    )
    assert.equal(sniffType(ascii('GIF89a....')), 'image/gif')
    assert.equal(sniffType(ascii('<html><script>alert(1)</script>')), null)
    assert.equal(sniffType(bytes()), null)
  })
})

describe('object keys', () => {
  const user = '11111111-1111-4111-8111-111111111111'
  const uuid = '0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e6f'

  it('builds <user>/<uuid>.<ext> and the r2 reference', () => {
    assert.equal(objectKey(user, uuid, 'image/jpeg'), `${user}/${uuid}.jpg`)
    assert.equal(refFor(`${user}/${uuid}.webp`), `r2:${user}/${uuid}.webp`)
  })

  it('accepts only the format the upload writes', () => {
    assert.equal(isValidKey(`${user}/${uuid}.webp`), true)
    for (const bad of [
      '',
      '..',
      '../x',
      `${user}/../${uuid}.webp`,
      `${user}/${uuid}.svg`,
      `${user}/${uuid}.webp/`,
      `${user}/${uuid.toUpperCase()}.webp`,
      `${user}/${uuid}.webp?x=1`,
      `${user}\\${uuid}.webp`,
      `${user}/${uuid}.webp%00`,
    ]) {
      assert.equal(isValidKey(bad), false, bad)
    }
  })
})

describe('bearer token', () => {
  it('reads the token from the Authorization header only', () => {
    assert.equal(
      bearerToken(new Request('https://x', { headers: { authorization: 'Bearer abc.def' } })),
      'abc.def',
    )
    assert.equal(
      bearerToken(new Request('https://x', { headers: { authorization: 'Basic abc' } })),
      null,
    )
    assert.equal(bearerToken(new Request('https://x')), null)
  })
})
