import { createClient } from '@supabase/supabase-js'
import { parseImageRef } from './imageRef'

// Both values are public by design: access is enforced by row-level security in the database.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

if (!url || !anonKey) {
  throw new Error(
    'VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be set (see frontend/.env.example)',
  )
}

export const supabase = createClient(url, anonKey, {
  // PKCE: the OAuth provider redirects back to /auth/callback?code=..., which the client exchanges.
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
  },
})

export const POST_IMAGES_BUCKET = 'post-images'

/** RSS feed and sitemap, served by the `feed` Edge Function (supabase/functions/feed). */
export const RSS_URL = `${url}/functions/v1/feed/rss.xml`

/**
 * The one place a stored image reference becomes a URL (see lib/imageRef.ts). R2 objects are
 * served same-origin at /img/<key>, Drive files at /img/gd/<file id>.
 */
export function postImageUrl(ref: string | null | undefined): string | null {
  const parsed = parseImageRef(ref)
  if (!parsed) return null
  switch (parsed.kind) {
    case 'supabase':
      return supabase.storage.from(POST_IMAGES_BUCKET).getPublicUrl(parsed.path).data.publicUrl
    case 'r2':
      return `/img/${parsed.key}`
    case 'gd':
      return `/img/gd/${parsed.fileId}`
  }
}
