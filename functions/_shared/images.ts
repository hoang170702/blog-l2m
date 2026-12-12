// Shared rules for the R2 image path: allowed types and size, magic-byte checks, the object key
// format and the JSON error shape. Pure functions, so the Node test runner can cover them.

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024

/** Allowed MIME types and the extension their keys use. */
export const IMAGE_TYPES: Readonly<Record<string, string>> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
}

/** Keys are `<user id>/<uuid>.<ext>`; anything else (dots, slashes, uppercase) is refused. */
export const KEY_PATTERN = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|jpg|png|gif)$/

export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable'

/** The subset of the R2 bucket binding this code uses. */
export interface R2Like {
  put(
    key: string,
    value: ArrayBuffer | Uint8Array,
    options?: { httpMetadata?: { contentType?: string; cacheControl?: string } },
  ): Promise<unknown>
  get(key: string): Promise<R2ObjectLike | null>
}

export interface R2ObjectLike {
  body: ReadableStream | null
  httpEtag: string
  httpMetadata?: { contentType?: string }
}

export class HttpError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers,
    },
  })
}

export function errorResponse(status: number, message: string): Response {
  return jsonResponse(status, { error: message })
}

/** The token from `Authorization: Bearer <token>`, or null. */
export function bearerToken(request: Request): string | null {
  const match = /^Bearer\s+(\S+)$/.exec(request.headers.get('authorization') ?? '')
  return match ? match[1] : null
}

/** The allowed image type named by a Content-Type header (parameters ignored), or null. */
export function declaredType(header: string | null): string | null {
  const type = (header ?? '').split(';')[0].trim().toLowerCase()
  return type in IMAGE_TYPES ? type : null
}

/** The image type the bytes actually start with (magic numbers), or null. */
export function sniffType(bytes: Uint8Array): string | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'image/jpeg'
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    ascii(1, 4) === 'PNG' &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a
  ) {
    return 'image/png'
  }
  if (bytes.length >= 6 && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a'))
    return 'image/gif'
  return null
}

/** Object key for an upload: generated here, never taken from the client. */
export function objectKey(userId: string, uuid: string, mime: string): string {
  return `${userId}/${uuid}.${IMAGE_TYPES[mime]}`
}

/** The reference stored in the database for an R2 object. */
export function refFor(key: string): string {
  return `r2:${key}`
}

export function isValidKey(key: string): boolean {
  return KEY_PATTERN.test(key)
}
