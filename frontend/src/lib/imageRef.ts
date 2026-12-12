/**
 * Stored image references. A plain value is a legacy Supabase Storage path (no prefix, no data
 * migration). `r2:<key>` is an object in the R2 bucket, served same-origin at `/img/<key>`.
 * `gd:<fileId>` is a Google Drive file, served same-origin at `/img/gd/<fileId>`.
 */
export type ImageRef =
  { kind: 'supabase'; path: string } | { kind: 'r2'; key: string } | { kind: 'gd'; fileId: string }

export function parseImageRef(value: string | null | undefined): ImageRef | null {
  if (!value) return null
  if (value.startsWith('r2:')) {
    const key = value.slice(3)
    return key ? { kind: 'r2', key } : null
  }
  if (value.startsWith('gd:')) {
    const fileId = value.slice(3)
    return fileId ? { kind: 'gd', fileId } : null
  }
  return { kind: 'supabase', path: value }
}

/**
 * Where new uploads go: Supabase Storage (default), Cloudflare R2, or Google Drive (the last resort).
 * Anything unknown, including a missing or unreadable setting, means Supabase.
 */
export type UploadTarget = 'supabase' | 'r2' | 'drive'

export function normalizeUploadTarget(value: unknown): UploadTarget {
  return value === 'r2' || value === 'drive' ? value : 'supabase'
}
