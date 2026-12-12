// Stored image references that point outside the Supabase bucket. `r2:` objects live in the R2
// bucket and `gd:` values name Google Drive files; neither is a path in post-images, so the
// cleanup must not treat them as Supabase paths.
const NON_SUPABASE_REF = /^(r2|gd):/

/** The post-images paths a list of stored references uses (nulls and R2/Drive refs are skipped). */
export function supabasePaths(values) {
  return new Set(values.filter((value) => typeof value === 'string' && value !== '' && !NON_SUPABASE_REF.test(value)))
}
