// Calls Supabase with the uploader's own access token. Auth is verified by Supabase Auth
// (GET /auth/v1/user), and the quota and suspension rules run in the RPCs as that user, so no
// service key is needed here.
import { HttpError } from './images.ts'

export interface SupabaseEnv {
  SUPABASE_URL?: string
  SUPABASE_ANON_KEY?: string
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

function config(env: SupabaseEnv): { base: string; anon: string } {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    throw new HttpError(503, 'Máy chủ chưa cấu hình Supabase.')
  }
  return { base: env.SUPABASE_URL.replace(/\/+$/, ''), anon: env.SUPABASE_ANON_KEY }
}

/** Returns the user id behind the token, or throws 401 when Supabase does not accept it. */
export async function verifyUser(
  env: SupabaseEnv,
  token: string,
  fetchFn: FetchLike,
): Promise<string> {
  const { base, anon } = config(env)
  const response = await fetchFn(`${base}/auth/v1/user`, {
    headers: { apikey: anon, authorization: `Bearer ${token}` },
  })
  if (!response.ok) throw new HttpError(401, 'Phiên đăng nhập không hợp lệ.')
  const body = (await response.json().catch(() => null)) as { id?: unknown } | null
  if (typeof body?.id !== 'string') throw new HttpError(401, 'Phiên đăng nhập không hợp lệ.')
  return body.id
}

const RPC_ERRORS: Record<string, [number, string]> = {
  '42501': [403, 'Tài khoản đang bị đình chỉ, không tải ảnh được.'],
  P0429: [429, 'Bạn đã tải quá 30 ảnh trong một giờ, thử lại sau.'],
  '22023': [400, 'Đường dẫn ảnh không hợp lệ.'],
}

/** Calls a public RPC with the caller's token; Postgres error codes map to HTTP statuses. */
export async function callRpc(
  env: SupabaseEnv,
  token: string,
  name: string,
  args: Record<string, unknown>,
  fetchFn: FetchLike,
): Promise<void> {
  const { base, anon } = config(env)
  const response = await fetchFn(`${base}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: anon, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(args),
  })
  if (response.ok) return
  const body = (await response.json().catch(() => ({}))) as { code?: string }
  const mapped = body.code ? RPC_ERRORS[body.code] : undefined
  if (mapped) throw new HttpError(mapped[0], mapped[1])
  throw new HttpError(500, 'Không lưu được ảnh, thử lại sau.')
}

export type UploadTarget = 'supabase' | 'r2' | 'drive'

/**
 * The upload_target setting, read server-side with the anon key (the setting is readable by anyone).
 * An unreadable or unknown value means Supabase, as in the browser.
 */
export async function readUploadTarget(
  env: SupabaseEnv,
  fetchFn: FetchLike,
): Promise<UploadTarget> {
  try {
    const { base, anon } = config(env)
    const response = await fetchFn(
      `${base}/rest/v1/site_settings?key=eq.upload_target&select=value`,
      {
        headers: { apikey: anon, accept: 'application/json' },
      },
    )
    if (!response.ok) return 'supabase'
    const rows = (await response.json()) as { value?: unknown }[]
    const value = rows[0]?.value
    return value === 'r2' || value === 'drive' ? value : 'supabase'
  } catch {
    return 'supabase'
  }
}

/** Calls a public RPC with the anon key only (for reads anyone may make). Returns the parsed rows. */
export async function callRpcAnon(
  env: SupabaseEnv,
  name: string,
  args: Record<string, unknown>,
  fetchFn: FetchLike,
): Promise<unknown[]> {
  const { base, anon } = config(env)
  const response = await fetchFn(`${base}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: anon, authorization: `Bearer ${anon}`, 'content-type': 'application/json' },
    body: JSON.stringify(args),
  })
  if (!response.ok) throw new HttpError(500, 'Không đọc được thông tin ảnh.')
  const rows = (await response.json()) as unknown
  return Array.isArray(rows) ? rows : []
}
