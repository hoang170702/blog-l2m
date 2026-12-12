import { afterEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  accessToken,
  clearTokenCache,
  createDriveClient,
  driveConfig,
  type DriveConfig,
} from '../../functions/_shared/drive.ts'

const CONFIG: DriveConfig = {
  clientId: 'client-id.apps',
  clientSecret: 'client-secret',
  refreshToken: 'refresh-1',
  folderId: 'folder-1',
  tokenUrl: 'https://oauth.test/token',
  apiBase: 'https://drive.test',
}
const FILE = {
  name: 'u1/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e6f.jpg',
  contentType: 'image/jpeg',
  bytes: new Uint8Array([0xff, 0xd8, 0xff]),
  ownerId: 'u1',
}

afterEach(() => clearTokenCache())

/** Scripted Drive: counts token refreshes and records every request. */
function scripted(
  options: { expiresIn?: number; tokenStatus?: number; uploadStatus?: number } = {},
) {
  const seen: { url: string; method: string; headers: Record<string, string>; body: unknown }[] = []
  let tokenCalls = 0
  const fetchFn = async (url: string, init?: RequestInit) => {
    const headers = Object.fromEntries(
      Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [
        k.toLowerCase(),
        v,
      ]),
    )
    seen.push({ url, method: init?.method ?? 'GET', headers, body: init?.body })
    if (url === CONFIG.tokenUrl) {
      tokenCalls++
      if (options.tokenStatus) return new Response('no', { status: options.tokenStatus })
      return Response.json({
        access_token: `token-${tokenCalls}`,
        expires_in: options.expiresIn ?? 3600,
      })
    }
    if (url.includes('/upload/drive/v3/files')) {
      if (options.uploadStatus) return new Response('no', { status: options.uploadStatus })
      return Response.json({ id: 'drivefile001' })
    }
    return new Response(new Uint8Array([1, 2, 3]), { status: 200 })
  }
  return { fetchFn, seen, tokens: () => tokenCalls }
}

describe('Drive configuration', () => {
  it('is off unless client id, secret, refresh token and folder are all set', () => {
    assert.equal(driveConfig({}), null)
    assert.equal(
      driveConfig({ GDRIVE_CLIENT_ID: 'a', GDRIVE_CLIENT_SECRET: 'b', GDRIVE_REFRESH_TOKEN: 'c' }),
      null,
    )
  })

  it('reads the four variables and defaults the endpoints to Google', () => {
    const config = driveConfig({
      GDRIVE_CLIENT_ID: 'a',
      GDRIVE_CLIENT_SECRET: 'b',
      GDRIVE_REFRESH_TOKEN: 'c',
      GDRIVE_FOLDER_ID: 'd',
    })
    assert.deepEqual(config, {
      clientId: 'a',
      clientSecret: 'b',
      refreshToken: 'c',
      folderId: 'd',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      apiBase: 'https://www.googleapis.com',
    })
  })
})

describe('access tokens', () => {
  it('exchanges the refresh token and reuses the access token until it nears expiry', async () => {
    const s = scripted({ expiresIn: 3600 })
    assert.equal(await accessToken(CONFIG, s.fetchFn, 0), 'token-1')
    assert.equal(await accessToken(CONFIG, s.fetchFn, 1_000), 'token-1')
    assert.equal(s.tokens(), 1)
    const body = new URLSearchParams(String(s.seen[0].body))
    assert.equal(body.get('grant_type'), 'refresh_token')
    assert.equal(body.get('refresh_token'), 'refresh-1')
    assert.equal(body.get('client_id'), 'client-id.apps')
  })

  it('refreshes once the cached token is within a minute of expiry', async () => {
    const s = scripted({ expiresIn: 3600 })
    await accessToken(CONFIG, s.fetchFn, 0)
    assert.equal(await accessToken(CONFIG, s.fetchFn, 3_600_000 - 30_000), 'token-2')
    assert.equal(s.tokens(), 2)
  })

  it('fails loudly when Google refuses the refresh token', async () => {
    const s = scripted({ tokenStatus: 400 })
    await assert.rejects(accessToken(CONFIG, s.fetchFn, 0), /refresh answered 400/)
  })
})

describe('upload', () => {
  it('posts a multipart body with the server name, the folder and the owner property, then returns the file id', async () => {
    const s = scripted()
    const id = await createDriveClient(CONFIG, s.fetchFn, () => 0).upload(FILE)
    assert.equal(id, 'drivefile001')
    const upload = s.seen.find((r) => r.url.includes('/upload/drive/v3/files'))!
    assert.equal(upload.method, 'POST')
    assert.match(upload.url, /uploadType=multipart/)
    assert.equal(upload.headers.authorization, 'Bearer token-1')
    assert.match(upload.headers['content-type'], /^multipart\/related; boundary=/)
    const text = new TextDecoder().decode(upload.body as Uint8Array)
    assert.match(text, /"parents":\["folder-1"\]/)
    assert.match(text, /"appProperties":\{"owner":"u1"\}/)
    assert.match(text, /"name":"u1\/0b8c1a8e-1b8f-4c1a-9d1e-7a2b3c4d5e6f\.jpg"/)
    assert.match(text, /content-type: image\/jpeg/)
  })

  it('fails when Drive refuses the upload (the caller then records nothing)', async () => {
    const s = scripted({ uploadStatus: 403 })
    await assert.rejects(
      createDriveClient(CONFIG, s.fetchFn, () => 0).upload(FILE),
      /upload answered 403/,
    )
  })
})

describe('download', () => {
  it('fetches the content with alt=media and the app token', async () => {
    const s = scripted()
    const response = await createDriveClient(CONFIG, s.fetchFn, () => 0).download('drivefile001')
    assert.equal(response.status, 200)
    const get = s.seen.find((r) => r.url.includes('/drive/v3/files/'))!
    assert.match(get.url, /\/drive\/v3\/files\/drivefile001\?alt=media/)
    assert.equal(get.headers.authorization, 'Bearer token-1')
  })
})

describe('metadata and removal', () => {
  it('describe returns the name and owner Drive stored, or null for an unknown file', async () => {
    const seen: string[] = []
    const fetchFn = async (url: string) => {
      seen.push(url)
      if (url === CONFIG.tokenUrl) return Response.json({ access_token: 't', expires_in: 3600 })
      if (url.includes('/drive/v3/files/known'))
        return Response.json({ id: 'known', name: 'u1/a.jpg', appProperties: { owner: 'u1' } })
      return new Response('', { status: 404 })
    }
    const client = createDriveClient(CONFIG, fetchFn, () => 0)
    assert.deepEqual(await client.describe('known'), { name: 'u1/a.jpg', ownerId: 'u1' })
    assert.equal(await client.describe('gone'), null)
    assert.match(seen[1], /fields=id,name,appProperties/)
  })

  it('remove deletes the file and tolerates one that is already gone', async () => {
    const methods: string[] = []
    const fetchFn = async (url: string, init?: RequestInit) => {
      if (url === CONFIG.tokenUrl) return Response.json({ access_token: 't', expires_in: 3600 })
      methods.push(`${init?.method} ${url}`)
      return new Response(null, { status: url.includes('gone') ? 404 : 204 })
    }
    const client = createDriveClient(CONFIG, fetchFn, () => 0)
    await client.remove('f1')
    await client.remove('gone')
    assert.deepEqual(methods, [
      `DELETE ${CONFIG.apiBase}/drive/v3/files/f1?supportsAllDrives=true`,
      `DELETE ${CONFIG.apiBase}/drive/v3/files/gone?supportsAllDrives=true`,
    ])
  })

  it("production config ignores override variables: the endpoints stay Google's", () => {
    const config = driveConfig({
      GDRIVE_CLIENT_ID: 'a',
      GDRIVE_CLIENT_SECRET: 'b',
      GDRIVE_REFRESH_TOKEN: 'c',
      GDRIVE_FOLDER_ID: 'd',
      GDRIVE_TOKEN_URL: 'https://attacker.example/token',
      GDRIVE_API_BASE: 'https://attacker.example',
    } as Parameters<typeof driveConfig>[0])
    assert.equal(config?.tokenUrl, 'https://oauth2.googleapis.com/token')
    assert.equal(config?.apiBase, 'https://www.googleapis.com')
  })
})
