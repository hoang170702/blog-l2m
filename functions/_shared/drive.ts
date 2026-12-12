// Google Drive, the third storage tier. The app acts as the owner's Google account through an OAuth
// refresh token (scope drive.file: only files the app creates are visible). Service accounts are not
// used: they have no Drive storage quota of their own.
//
// Env (Pages variables or secrets, names only): GDRIVE_CLIENT_ID, GDRIVE_CLIENT_SECRET,
// GDRIVE_REFRESH_TOKEN, GDRIVE_FOLDER_ID. The endpoints are Google's and are fixed here: the only
// way to point the code elsewhere is to pass a config in (tests do; production never does).

export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
export const GOOGLE_API_BASE = 'https://www.googleapis.com'

export interface DriveEnv {
  GDRIVE_CLIENT_ID?: string
  GDRIVE_CLIENT_SECRET?: string
  GDRIVE_REFRESH_TOKEN?: string
  GDRIVE_FOLDER_ID?: string
}

export interface DriveConfig {
  clientId: string
  clientSecret: string
  refreshToken: string
  folderId: string
  tokenUrl: string
  apiBase: string
}

export interface DriveUpload {
  /** Server-generated name, `<user id>/<uuid>.<ext>`. */
  name: string
  contentType: string
  bytes: Uint8Array
  /** Stored as an appProperty so the owner can be checked later. */
  ownerId: string
}

/** What Drive says about a file: its name and the owner recorded at upload time. */
export interface DriveFileInfo {
  name: string | null
  ownerId: string | null
}

export interface DriveClient {
  upload(file: DriveUpload): Promise<string>
  download(fileId: string): Promise<Response>
  describe(fileId: string): Promise<DriveFileInfo | null>
  remove(fileId: string): Promise<void>
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

/** The Drive config from the env, or null when any required variable is missing. */
export function driveConfig(env: DriveEnv): DriveConfig | null {
  if (
    !env.GDRIVE_CLIENT_ID ||
    !env.GDRIVE_CLIENT_SECRET ||
    !env.GDRIVE_REFRESH_TOKEN ||
    !env.GDRIVE_FOLDER_ID
  ) {
    return null
  }
  return {
    clientId: env.GDRIVE_CLIENT_ID,
    clientSecret: env.GDRIVE_CLIENT_SECRET,
    refreshToken: env.GDRIVE_REFRESH_TOKEN,
    folderId: env.GDRIVE_FOLDER_ID,
    tokenUrl: GOOGLE_TOKEN_URL,
    apiBase: GOOGLE_API_BASE,
  }
}

/** Access tokens per refresh token, kept in memory for the life of the isolate. */
const tokenCache = new Map<string, { token: string; expiresAt: number }>()
const EARLY_REFRESH_MS = 60_000

/** Returns a valid access token, refreshing it when it is missing or about to expire. */
export async function accessToken(
  config: DriveConfig,
  fetchFn: FetchLike,
  now: number,
): Promise<string> {
  const cached = tokenCache.get(config.refreshToken)
  if (cached && cached.expiresAt - EARLY_REFRESH_MS > now) return cached.token
  const response = await fetchFn(config.tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
      grant_type: 'refresh_token',
    }),
  })
  if (!response.ok) throw new Error(`Drive token refresh answered ${response.status}`)
  const body = (await response.json()) as { access_token?: unknown; expires_in?: unknown }
  if (typeof body.access_token !== 'string')
    throw new Error('Drive token response has no access_token')
  const lifetime = typeof body.expires_in === 'number' ? body.expires_in : 3600
  tokenCache.set(config.refreshToken, {
    token: body.access_token,
    expiresAt: now + lifetime * 1000,
  })
  return body.access_token
}

/** Test helper: forget cached tokens. */
export function clearTokenCache(): void {
  tokenCache.clear()
}

export function createDriveClient(
  config: DriveConfig,
  fetchFn: FetchLike = (input, init) => fetch(input, init),
  now: () => number = () => Date.now(),
): DriveClient {
  return {
    async upload(file) {
      const token = await accessToken(config, fetchFn, now())
      const boundary = `img-${crypto.randomUUID()}`
      const metadata = JSON.stringify({
        name: file.name,
        parents: [config.folderId],
        appProperties: { owner: file.ownerId },
      })
      const enc = new TextEncoder()
      const head = enc.encode(
        `--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${metadata}` +
          `\r\n--${boundary}\r\ncontent-type: ${file.contentType}\r\n\r\n`,
      )
      const tail = enc.encode(`\r\n--${boundary}--`)
      const body = new Uint8Array(head.length + file.bytes.length + tail.length)
      body.set(head, 0)
      body.set(file.bytes, head.length)
      body.set(tail, head.length + file.bytes.length)
      const response = await fetchFn(
        `${config.apiBase}/upload/drive/v3/files?uploadType=multipart&fields=id&supportsAllDrives=true`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${token}`,
            'content-type': `multipart/related; boundary=${boundary}`,
          },
          body,
        },
      )
      if (!response.ok) throw new Error(`Drive upload answered ${response.status}`)
      const created = (await response.json()) as { id?: unknown }
      if (typeof created.id !== 'string') throw new Error('Drive upload returned no file id')
      return created.id
    },

    async describe(fileId) {
      const token = await accessToken(config, fetchFn, now())
      const response = await fetchFn(
        `${config.apiBase}/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,appProperties&supportsAllDrives=true`,
        { headers: { authorization: `Bearer ${token}` } },
      )
      if (response.status === 404) return null
      if (!response.ok) throw new Error(`Drive metadata answered ${response.status}`)
      const body = (await response.json()) as {
        name?: unknown
        appProperties?: { owner?: unknown }
      }
      return {
        name: typeof body.name === 'string' ? body.name : null,
        ownerId: typeof body.appProperties?.owner === 'string' ? body.appProperties.owner : null,
      }
    },

    async remove(fileId) {
      const token = await accessToken(config, fetchFn, now())
      const response = await fetchFn(
        `${config.apiBase}/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
        {
          method: 'DELETE',
          headers: { authorization: `Bearer ${token}` },
        },
      )
      if (!response.ok && response.status !== 404)
        throw new Error(`Drive delete answered ${response.status}`)
    },

    async download(fileId) {
      const token = await accessToken(config, fetchFn, now())
      return fetchFn(
        `${config.apiBase}/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
        {
          headers: { authorization: `Bearer ${token}` },
        },
      )
    },
  }
}
