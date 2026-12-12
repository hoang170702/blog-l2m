// GET /img/<user id>/<uuid>.<ext>: streams a stored R2 image.
// GET /img/gd/<file id>: streams a Google Drive file the app recorded (only recorded ids are served).
// Keys are checked against the one format the upload writes, so `..`, dot segments and listings never
// reach R2 or Drive.
import {
  createDriveClient,
  driveConfig,
  type DriveClient,
  type DriveEnv,
} from '../_shared/drive.ts'
import {
  HttpError,
  IMMUTABLE_CACHE,
  errorResponse,
  isValidKey,
  type R2Like,
} from '../_shared/images.ts'
import { callRpcAnon, type SupabaseEnv } from '../_shared/supabase.ts'

export type ImageEnv = SupabaseEnv & DriveEnv & { IMAGES?: R2Like }

export interface ImageDeps {
  /** Content type of a recorded Drive file, or null. */
  driveContentType(fileId: string): Promise<string | null>
  drive: DriveClient | null
}

const DRIVE_ID = /^[A-Za-z0-9_-]{10,200}$/

export async function handleImage(
  request: Request,
  env: ImageEnv,
  segments: string[],
  deps: ImageDeps = defaultImageDeps(env),
): Promise<Response> {
  try {
    if (segments[0] === 'gd') return await serveDrive(request, segments, deps)
    if (!env.IMAGES) throw new HttpError(503, 'Máy chủ chưa gắn kho ảnh R2.')
    const key = segments.join('/')
    if (!isValidKey(key)) throw new HttpError(400, 'Đường dẫn ảnh không hợp lệ.')
    const object = await env.IMAGES.get(key)
    if (!object) throw new HttpError(404, 'Không tìm thấy ảnh.')

    const headers = {
      'content-type': object.httpMetadata?.contentType ?? 'application/octet-stream',
      'cache-control': IMMUTABLE_CACHE,
      etag: object.httpEtag,
      'x-content-type-options': 'nosniff',
    }
    if (request.headers.get('if-none-match') === object.httpEtag) {
      return new Response(null, { status: 304, headers })
    }
    return new Response(request.method === 'HEAD' ? null : object.body, { status: 200, headers })
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error.status, error.message)
    console.error('image read failed', error instanceof Error ? error.message : error)
    return errorResponse(500, 'Không đọc được ảnh.')
  }
}

async function serveDrive(
  request: Request,
  segments: string[],
  deps: ImageDeps,
): Promise<Response> {
  const fileId = segments[1] ?? ''
  if (segments.length !== 2 || !DRIVE_ID.test(fileId))
    throw new HttpError(400, 'Mã tệp không hợp lệ.')
  if (!deps.drive) throw new HttpError(503, 'Google Drive chưa được cấu hình.')
  const contentType = await deps.driveContentType(fileId)
  if (!contentType) throw new HttpError(404, 'Không tìm thấy ảnh.')

  const etag = `"gd-${fileId}"`
  const headers = {
    'content-type': contentType,
    'cache-control': IMMUTABLE_CACHE,
    etag,
    'x-content-type-options': 'nosniff',
  }
  if (request.headers.get('if-none-match') === etag)
    return new Response(null, { status: 304, headers })

  const upstream = await deps.drive.download(fileId)
  if (upstream.status === 404) throw new HttpError(404, 'Không tìm thấy ảnh.')
  if (!upstream.ok || !upstream.body)
    throw new HttpError(502, 'Google Drive chưa trả được ảnh, thử lại sau.')
  return new Response(request.method === 'HEAD' ? null : upstream.body, { status: 200, headers })
}

function defaultImageDeps(env: ImageEnv): ImageDeps {
  const config = driveConfig(env)
  return {
    driveContentType: async (fileId) => {
      const rows = await callRpcAnon(env, 'drive_file_info', { p_file_id: fileId }, (input, init) =>
        fetch(input, init),
      )
      const row = rows[0] as { content_type?: unknown } | undefined
      return typeof row?.content_type === 'string' ? row.content_type : null
    },
    drive: config ? createDriveClient(config) : null,
  }
}

/** The part of the Workers Cache API this route uses. */
export interface EdgeCache {
  match(key: Request): Promise<Response | undefined>
  put(key: Request, response: Response): Promise<void>
}

/** caches.default when the runtime has it (Pages on Cloudflare; not in local tests). */
export function defaultEdgeCache(): EdgeCache | null {
  const cache = (globalThis as { caches?: { default?: EdgeCache } }).caches?.default
  return cache ?? null
}

/**
 * Cache key from the path only: query strings and request headers never change it, so every
 * variant of one image shares one entry. Only the path matters because every image is immutable.
 */
export function cacheKeyFor(request: Request, segments: string[]): Request {
  const origin = new URL(request.url).origin
  return new Request(`${origin}/__img-cache/${segments.map(encodeURIComponent).join('/')}`)
}

/**
 * Serves from the edge cache when it has the image, otherwise runs the handler and stores its 200
 * response in the background. Errors and 304s are never stored. HEAD and other methods bypass it.
 */
export async function serveCached(
  request: Request,
  segments: string[],
  run: () => Promise<Response>,
  options: { cache?: EdgeCache | null; waitUntil?: (promise: Promise<unknown>) => void } = {},
): Promise<Response> {
  const cache = options.cache === undefined ? defaultEdgeCache() : options.cache
  if (!cache || request.method !== 'GET') return run()

  const key = cacheKeyFor(request, segments)
  let hit: Response | undefined
  try {
    hit = await cache.match(key)
  } catch {
    hit = undefined
  }
  if (hit) {
    const etag = hit.headers.get('etag')
    if (etag && request.headers.get('if-none-match') === etag) {
      return new Response(null, { status: 304, headers: hit.headers })
    }
    return new Response(hit.body, { status: hit.status, headers: hit.headers })
  }

  const response = await run()
  if (response.status === 200) {
    const store = cache.put(key, response.clone()).catch(() => undefined)
    if (options.waitUntil) options.waitUntil(store)
    else await store
  }
  return response
}

export function onRequestGet(context: {
  request: Request
  env: ImageEnv
  params: { path?: string | string[] }
  waitUntil?: (promise: Promise<unknown>) => void
}): Promise<Response> {
  const segments = segmentsOf(context.params.path)
  return serveCached(
    context.request,
    segments,
    () => handleImage(context.request, context.env, segments),
    {
      // Called through the context: the runtime's waitUntil must keep its `this`.
      waitUntil: context.waitUntil ? (promise) => context.waitUntil!(promise) : undefined,
    },
  )
}

export function onRequestHead(context: {
  request: Request
  env: ImageEnv
  params: { path?: string | string[] }
}): Promise<Response> {
  return handleImage(context.request, context.env, segmentsOf(context.params.path))
}

function segmentsOf(path: string | string[] | undefined): string[] {
  if (Array.isArray(path)) return path
  return path ? [path] : []
}
