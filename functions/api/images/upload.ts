// POST /api/images/upload: stores one prepared image in the tier the admin chose (site setting
// upload_target, read here on the server): 'r2' returns `r2:<key>`, 'drive' returns `gd:<file id>`.
// 'supabase' is refused with 409: the browser uploads to Supabase Storage itself.
// Same rules for every tier: signed in, not suspended, 30 uploads an hour for non-admins (counted
// in the database, shared by all tiers), allowed types, 2 MiB, magic bytes checked.
import {
  createDriveClient,
  driveConfig,
  type DriveClient,
  type DriveEnv,
} from '../../_shared/drive.ts'
import {
  HttpError,
  IMMUTABLE_CACHE,
  MAX_IMAGE_BYTES,
  bearerToken,
  declaredType,
  errorResponse,
  jsonResponse,
  objectKey,
  refFor,
  sniffType,
  type R2Like,
} from '../../_shared/images.ts'
import {
  callRpc,
  readUploadTarget,
  verifyUser,
  type FetchLike,
  type SupabaseEnv,
  type UploadTarget,
} from '../../_shared/supabase.ts'

export type UploadEnv = SupabaseEnv & DriveEnv & { IMAGES?: R2Like }

/** Everything the handler talks to, so tests can replace the network. */
export interface UploadDeps {
  verify(token: string): Promise<string>
  target(): Promise<UploadTarget>
  reserve(token: string, key: string): Promise<void>
  recordDrive(token: string, key: string, fileId: string, contentType: string): Promise<void>
  drive: DriveClient | null
  /** Whether the R2 binding is present. */
  hasR2: boolean
  uuid(): string
}

export async function handleUpload(
  request: Request,
  env: UploadEnv,
  deps: UploadDeps,
): Promise<Response> {
  try {
    const token = bearerToken(request)
    if (!token) throw new HttpError(401, 'Bạn cần đăng nhập để tải ảnh.')
    const userId = await deps.verify(token)

    const target = await deps.target()
    if (target === 'supabase') {
      throw new HttpError(409, 'Ảnh đang lưu trên Supabase Storage; trình duyệt tải lên trực tiếp.')
    }
    if (target === 'r2' && !deps.hasR2) throw new HttpError(503, 'Máy chủ chưa gắn kho ảnh R2.')
    if (target === 'drive' && !deps.drive) {
      throw new HttpError(
        503,
        'Google Drive chưa được cấu hình (GDRIVE_CLIENT_ID, GDRIVE_CLIENT_SECRET, GDRIVE_REFRESH_TOKEN, GDRIVE_FOLDER_ID).',
      )
    }

    const mime = declaredType(request.headers.get('content-type'))
    if (!mime) throw new HttpError(415, 'Chỉ nhận ảnh JPEG, PNG, WebP hoặc GIF.')
    // A declared length over the cap is refused early; the body is read with a byte cap either way,
    // so a missing or wrong Content-Length never reads more than the cap plus one byte.
    const declared = request.headers.get('content-length')
    if (declared !== null && Number(declared) > MAX_IMAGE_BYTES)
      throw new HttpError(413, 'Ảnh vượt quá 2 MiB.')
    const bytes = await readCapped(request, MAX_IMAGE_BYTES)
    if (bytes.byteLength === 0) throw new HttpError(400, 'Ảnh trống.')
    if (sniffType(bytes) !== mime)
      throw new HttpError(415, 'Nội dung tệp không khớp loại ảnh đã khai báo.')

    const key = objectKey(userId, deps.uuid(), mime)
    // The quota and suspension checks run (and count this upload) before anything is stored.
    await deps.reserve(token, key)

    if (target === 'r2') {
      await (env.IMAGES as R2Like).put(key, bytes, {
        httpMetadata: { contentType: mime, cacheControl: IMMUTABLE_CACHE },
      })
      return jsonResponse(200, { ref: refFor(key) })
    }

    // Drive: upload, then check what Drive stored (name = the reserved key, owner = the caller) before
    // recording. If the check or the record fails, the new file is removed again (best effort).
    const drive = deps.drive as DriveClient
    const fileId = await drive.upload({ name: key, contentType: mime, bytes, ownerId: userId })
    try {
      const info = await drive.describe(fileId)
      if (!info || info.name !== key || info.ownerId !== userId) {
        throw new Error('the Drive file does not match the reservation')
      }
      await deps.recordDrive(token, key, fileId, mime)
    } catch (error) {
      await drive.remove(fileId).catch(() => undefined)
      throw error
    }
    return jsonResponse(200, { ref: `gd:${fileId}` })
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error.status, error.message)
    console.error('image upload failed', error instanceof Error ? error.message : error)
    return errorResponse(500, 'Không tải được ảnh, thử lại sau.')
  }
}

/** The request body, read chunk by chunk; more than `max` bytes is refused (413) and the stream is cancelled. */
async function readCapped(request: Request, max: number): Promise<Uint8Array> {
  const reader = request.body?.getReader()
  if (!reader) return new Uint8Array(0)
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > max) {
      await reader.cancel()
      throw new HttpError(413, 'Ảnh vượt quá 2 MiB.')
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

/** Production wiring: Supabase for auth, setting, quota and records; Drive only when its env is set. */
function defaultDeps(env: UploadEnv, fetchFn: FetchLike): UploadDeps {
  const config = driveConfig(env)
  return {
    verify: (token) => verifyUser(env, token, fetchFn),
    target: () => readUploadTarget(env, fetchFn),
    reserve: (token, key) => callRpc(env, token, 'reserve_image_upload', { p_key: key }, fetchFn),
    recordDrive: (token, key, fileId, contentType) =>
      callRpc(
        env,
        token,
        'record_drive_file',
        { p_key: key, p_file_id: fileId, p_content_type: contentType },
        fetchFn,
      ),
    drive: config ? createDriveClient(config, fetchFn) : null,
    hasR2: Boolean(env.IMAGES),
    uuid: () => crypto.randomUUID(),
  }
}

export function onRequestPost(context: { request: Request; env: UploadEnv }): Promise<Response> {
  return handleUpload(context.request, context.env, defaultDeps(context.env, fetch))
}
