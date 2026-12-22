/**
 * Data layer on supabase-js. Access rules live in the database (RLS, grants, RPCs in
 * supabase/migrations); these functions only shape queries and map rows to UI types.
 */
import type { PostgrestError } from '@supabase/supabase-js'
import { CHAT_PAGE } from '../lib/chat'
import { foldVi } from '../lib/fold'
import { prepareImage, type CropRect, type ImageShape, type PreparedImage } from '../lib/image'
import { normalizeUploadTarget, parseImageRef, type UploadTarget } from '../lib/imageRef'
import { POST_IMAGES_BUCKET, postImageUrl, supabase } from '../lib/supabase'
import { ApiError, toApiError, unwrap } from './client'
import type {
  AdminComment,
  AdminPost,
  Author,
  BlockedClient,
  ChatMessage,
  CommentClient,
  Comment,
  CommentStatus,
  DashboardStats,
  DmThread,
  Member,
  Notification,
  NotificationKind,
  OAuthProvider,
  Page,
  PostDetail,
  PostInput,
  PostSeries,
  PostStatus,
  PostSummary,
  ProfileInput,
  Report,
  ReportStatus,
  Series,
  ReportTarget,
  Term,
  User,
} from './types'

export type TermKind = 'categories' | 'tags'

const PAGE_SIZE = 10
// admin_list_users pages by 20 (supabase/migrations/20261124090100_community_safety.sql).
const MEMBERS_PAGE_SIZE = 20
// Ids go straight into filters; a malformed one would make PostgREST answer 400 instead of "not found".
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// ---------------------------------------------------------------------------
// Rows and mapping
// ---------------------------------------------------------------------------

interface TermRow {
  id: string
  name: string
  slug: string
}

interface ProfileRow {
  id: string
  display_name: string
  avatar_url: string | null
  avatar_path: string | null
  bio?: string | null
}

interface SeriesRow {
  id: string
  title: string
  slug: string
  description: string | null
  author_id: string
}

interface PostRow {
  id: string
  title: string
  slug: string
  excerpt: string | null
  cover_image_path: string | null
  published_at: string | null
  category: TermRow | null
  post_tags: { tag: TermRow | null }[]
  author: ProfileRow | null
  stats: { view_count: number; like_count: number } | null
  /** PostgREST embedded count, only selected for the author's own list. */
  comments?: { count: number }[]
  author_id: string | null
  content: string
  status: 'draft' | 'published'
  hidden_at: string | null
  series_id: string | null
  series_order: number | null
  series?: SeriesRow | null
  created_at: string
  updated_at: string
}

interface CommentRow {
  id: string
  parent_id: string | null
  masked: boolean
  client_hint: string | null
  author_name: string
  content: string
  created_at: string
  status: 'approved' | 'rejected'
  post_id: string
  post: { title: string; slug: string } | null
}

const TERM = 'id, name, slug'
const PROFILE = 'id, display_name, avatar_url, avatar_path'
const AUTHOR = `author:profiles!posts_author_profile_fkey(${PROFILE})`
const STATS = 'stats:post_stats(view_count, like_count)'
const SUMMARY = `id, title, slug, excerpt, cover_image_path, published_at, hidden_at, author_id, category:categories(${TERM}), post_tags(tag:tags(${TERM})), ${AUTHOR}, ${STATS}`
const SERIES = 'id, title, slug, description, author_id'
const DETAIL = `${SUMMARY}, content, series_id, series_order, series:series(${SERIES})`
const ADMIN_POST = `${DETAIL}, status, created_at, updated_at, comments(count)`
// `post` is an inner join so authors can filter the moderation queue to their own posts.
const ADMIN_COMMENT =
  'id, parent_id, author_name, content, status, created_at, masked, client_hint, post_id, post:posts!inner(title, slug, author_id)'
const REPORT =
  'id, reason, status, created_at, post:posts(id, title, slug), comment:comments(id, content, author_name, status, post:posts(title, slug))'

/** An uploaded avatar wins over the sign-in provider's picture. */
function avatarOf(row: Pick<ProfileRow, 'avatar_url' | 'avatar_path'>) {
  return row.avatar_path ? postImageUrl(row.avatar_path) : row.avatar_url
}

function toAuthor(row: ProfileRow | null): Author | null {
  return row
    ? { id: row.id, name: row.display_name, avatarUrl: avatarOf(row), bio: row.bio ?? null }
    : null
}

function toSummary(row: PostRow): PostSummary {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt,
    coverImageUrl: row.cover_image_path ? postImageUrl(row.cover_image_path) : null,
    publishedAt: row.published_at,
    category: row.category,
    tags: row.post_tags
      .map((link) => link.tag)
      .filter((tag): tag is TermRow => tag !== null)
      .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    author: toAuthor(row.author),
    views: Number(row.stats?.view_count ?? 0),
    likes: Number(row.stats?.like_count ?? 0),
  }
}

function toSeries(row: SeriesRow): Series {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    description: row.description,
    authorId: row.author_id,
  }
}

function toDetail(row: PostRow, parts: PostSeries['parts'] = []): PostDetail {
  return {
    ...toSummary(row),
    content: row.content,
    hiddenAt: row.hidden_at,
    series: row.series ? { ...toSeries(row.series), order: row.series_order, parts } : null,
  }
}

function toAdminPost(row: PostRow): AdminPost {
  return {
    ...toDetail(row),
    coverImagePath: row.cover_image_path,
    authorId: row.author_id,
    status: row.status === 'published' ? 'PUBLISHED' : 'DRAFT',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    hiddenAt: row.hidden_at,
    seriesId: row.series_id,
    seriesOrder: row.series_order,
    comments: Number(row.comments?.[0]?.count ?? 0),
  }
}

type PublicCommentRow = Pick<
  CommentRow,
  'id' | 'parent_id' | 'author_name' | 'content' | 'created_at' | 'masked' | 'client_hint'
>

function toComment(row: PublicCommentRow): Comment {
  return {
    id: row.id,
    parentId: row.parent_id,
    authorName: row.author_name,
    content: row.content,
    createdAt: row.created_at,
    masked: row.masked,
    clientHint: row.client_hint,
  }
}

function toAdminComment(row: CommentRow): AdminComment {
  return {
    ...toComment(row),
    status: row.status.toUpperCase() as CommentStatus,
    postId: row.post_id,
    post: row.post ?? { title: '', slug: '' },
  }
}

interface ListResult {
  data: unknown[] | null
  error: PostgrestError | null
  count: number | null
}

function toPage<R, T>(result: ListResult, page: number, map: (row: R) => T): Page<T> {
  // PGRST103: the requested range starts past the last row (e.g. a stale ?page= link).
  if (result.error?.code === 'PGRST103') return { items: [], total: 0, page, limit: PAGE_SIZE }
  if (result.error) throw toApiError(result.error)
  return {
    items: (result.data as R[]).map(map),
    total: result.count ?? 0,
    page,
    limit: PAGE_SIZE,
  }
}

function range(page: number): [number, number] {
  const from = (page - 1) * PAGE_SIZE
  return [from, from + PAGE_SIZE - 1]
}

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

function notFound(): never {
  throw new ApiError(404, 'Không tìm thấy.')
}

async function count(result: PromiseLike<{ count: number | null; error: PostgrestError | null }>) {
  const { count, error } = await result
  if (error) throw toApiError(error)
  return count ?? 0
}

/**
 * Removes a cover that no post uses any more (D39). Best effort: Storage RLS only lets the
 * owner or an admin delete, and a failed clean-up must never fail the save or delete.
 */
async function removeImage(ref: string | null | undefined) {
  // Only Supabase objects are deleted here. R2 and Drive copies are kept in phase 1 (a known leak).
  const parsed = parseImageRef(ref)
  if (parsed?.kind !== 'supabase') return
  await supabase.storage
    .from(POST_IMAGES_BUCKET)
    .remove([parsed.path])
    .catch(() => undefined)
}

/** The upload target from the site setting. A missing or unreadable setting means Supabase. */
export async function currentUploadTarget(): Promise<UploadTarget> {
  try {
    const { data, error } = await supabase
      .from('site_settings')
      .select('value')
      .eq('key', 'upload_target')
      .maybeSingle()
    if (error) return 'supabase'
    return normalizeUploadTarget((data as { value?: unknown } | null)?.value)
  } catch {
    return 'supabase'
  }
}

/**
 * Uploads a prepared image to the server-side upload endpoint (R2 or Drive, decided by the server from the
 * same setting). Returns the reference it stores: `r2:<key>` or `gd:<file id>`.
 */
async function uploadThroughFunctions(image: PreparedImage): Promise<string> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new ApiError(401, 'Bạn cần đăng nhập.')
  const response = await fetch('/api/images/upload', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': image.contentType },
    body: image.blob,
  })
  const body = (await response.json().catch(() => ({}))) as { ref?: unknown; error?: unknown }
  if (!response.ok || typeof body.ref !== 'string') {
    throw new ApiError(
      response.status || 500,
      `Tải ảnh thất bại: ${typeof body.error === 'string' ? body.error : response.statusText}`,
    )
  }
  return body.ref
}

interface ReportRow {
  id: string
  reason: string
  status: 'open' | 'resolved' | 'dismissed'
  created_at: string
  post: { id: string; title: string; slug: string } | null
  comment: {
    id: string
    content: string
    author_name: string
    status: 'approved' | 'rejected'
    post: { title: string; slug: string } | null
  } | null
}

function toReport(row: ReportRow): Report {
  return {
    id: row.id,
    reason: row.reason,
    status: row.status.toUpperCase() as ReportStatus,
    createdAt: row.created_at,
    post: row.post,
    comment: row.comment && {
      id: row.comment.id,
      content: row.comment.content,
      authorName: row.comment.author_name,
      status: row.comment.status.toUpperCase() as CommentStatus,
      post: row.comment.post,
    },
  }
}

const now = () => new Date().toISOString()

// Margin for a browser clock that runs behind the database's: without it, a post published a
// moment ago (published_at = server time) would be filtered out of the lists.
const CLOCK_SKEW_MS = 5 * 60_000

/**
 * RLS already hides scheduled posts from visitors and other members; only a signed-in author
 * (or an admin) can read posts scheduled for later, so only then do public lists filter by time.
 */
async function scheduledCutoff(): Promise<string | null> {
  const { data } = await supabase.auth.getSession()
  return data.session ? new Date(Date.now() + CLOCK_SKEW_MS).toISOString() : null
}

async function currentUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession()
  const id = data.session?.user.id
  if (!id) throw new ApiError(401, 'Bạn cần đăng nhập.')
  return id
}

// ---------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------

export const publicApi = {
  async posts({
    page = 1,
    category,
    tag,
    author,
    following,
    series,
    q,
  }: {
    page?: number
    category?: string
    tag?: string
    /** Profile id: only this author's posts (D41). */
    author?: string
    /** Only posts of authors the signed-in user follows (D43). */
    following?: boolean
    /** Series id: its parts in order (D47). */
    series?: string
    q?: string
  }): Promise<Page<PostSummary>> {
    const empty: Page<PostSummary> = { items: [], total: 0, page, limit: PAGE_SIZE }
    if (author !== undefined && !UUID.test(author)) return empty
    // Signed-in users can also read their own drafts through RLS, so public pages filter on status.
    // Authors and admins can read hidden posts (D49), so public lists leave them out explicitly.
    let query = supabase
      .from('posts')
      .select(SUMMARY, { count: 'exact' })
      .eq('status', 'published')
      .is('hidden_at', null)
    const cutoff = await scheduledCutoff()
    if (cutoff) query = query.lte('published_at', cutoff)

    if (category) {
      const found = unwrap(
        await supabase.from('categories').select('id').eq('slug', category).maybeSingle(),
      ) as { id: string } | null
      if (!found) return empty
      query = query.eq('category_id', found.id)
    }
    if (tag) {
      const found = unwrap(
        await supabase.from('tags').select('id').eq('slug', tag).maybeSingle(),
      ) as { id: string } | null
      if (!found) return empty
      const links = unwrap(
        await supabase.from('post_tags').select('post_id').eq('tag_id', found.id),
      ) as { post_id: string }[]
      if (links.length === 0) return empty
      query = query.in(
        'id',
        links.map((link) => link.post_id),
      )
    }
    if (author) query = query.eq('author_id', author)
    if (series) query = query.eq('series_id', series)
    if (following) {
      const ids = await publicApi.followedAuthorIds()
      if (ids.length === 0) return empty
      query = query.in('author_id', ids)
    }
    // Title, excerpt and content, ignoring case and accents (D40).
    if (q?.trim()) query = query.ilike('search_text', `%${escapeLike(foldVi(q.trim()))}%`)

    const ordered = series
      ? query
          .order('series_order', { ascending: true, nullsFirst: false })
          .order('published_at', { ascending: true })
      : query.order('published_at', { ascending: false })
    const result = await ordered.range(...range(page))
    return toPage(result, page, toSummary)
  },

  /** Public author card for `/u/:id`; null for an unknown or malformed id. */
  async author(id: string): Promise<Author | null> {
    if (!UUID.test(id)) return null
    const [row, followers] = await Promise.all([
      supabase.from('profiles').select(`${PROFILE}, bio`).eq('id', id).maybeSingle(),
      supabase.rpc('follower_count', { p_author: id }),
    ])
    const author = toAuthor(unwrap(row) as ProfileRow | null)
    return author ? { ...author, followers: Number(unwrap(followers) ?? 0) } : null
  },

  // Notifications (D44): RLS limits every query to the caller's own rows.
  async unreadNotifications(): Promise<number> {
    return count(
      supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .is('read_at', null),
    )
  },

  async notifications(): Promise<Notification[]> {
    const rows = unwrap(
      await supabase
        .from('notifications')
        .select('id, kind, actor_name, created_at, read_at, post:posts(title, slug)')
        .order('created_at', { ascending: false })
        .limit(50),
    ) as unknown as {
      id: string
      kind: NotificationKind
      actor_name: string
      created_at: string
      read_at: string | null
      post: { title: string; slug: string } | null
    }[]
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      actorName: row.actor_name,
      post: row.post,
      createdAt: row.created_at,
      readAt: row.read_at,
    }))
  },

  async markNotificationsRead(): Promise<void> {
    unwrap(await supabase.rpc('mark_notifications_read'))
  },

  // Follows (D43): RLS limits every query to the caller's own rows.
  async followedAuthorIds(): Promise<string[]> {
    const rows = unwrap(await supabase.from('follows').select('author_id')) as {
      author_id: string
    }[]
    return rows.map((row) => row.author_id)
  },

  async following(authorId: string): Promise<boolean> {
    const rows = unwrap(
      await supabase.from('follows').select('author_id').eq('author_id', authorId),
    ) as unknown[]
    return rows.length > 0
  },

  async setFollowing(authorId: string, on: boolean): Promise<void> {
    if (on) unwrap(await supabase.from('follows').insert({ author_id: authorId }))
    else unwrap(await supabase.from('follows').delete().eq('author_id', authorId))
  },

  async post(slug: string): Promise<PostDetail> {
    const row = unwrap(
      await supabase
        .from('posts')
        .select(DETAIL)
        .eq('slug', slug)
        .eq('status', 'published')
        // No time filter: RLS hides scheduled posts except from their author and admins, who
        // may preview them; a client-side clock check would 404 a post published a moment ago.
        .maybeSingle(),
    ) as PostRow | null
    if (!row) return notFound()
    // The other parts of the series, in order; RLS leaves out drafts and hidden posts.
    const parts = row.series_id
      ? (unwrap(
          await supabase
            .from('posts')
            .select('title, slug, series_order')
            .eq('series_id', row.series_id)
            .eq('status', 'published')
            .is('hidden_at', null)
            .order('series_order', { ascending: true, nullsFirst: false })
            .order('published_at', { ascending: true }),
        ) as { title: string; slug: string; series_order: number | null }[])
      : []
    return toDetail(
      row,
      parts.map((part) => ({ title: part.title, slug: part.slug, order: part.series_order })),
    )
  },

  /** A series by slug, for /series/:slug (D47). */
  async series(slug: string): Promise<Series | null> {
    const row = unwrap(
      await supabase.from('series').select(SERIES).eq('slug', slug).maybeSingle(),
    ) as SeriesRow | null
    return row ? toSeries(row) : null
  },

  /** Up to three newer posts sharing the category or a tag, newest first. */
  async related(post: PostDetail): Promise<PostSummary[]> {
    const filters: string[] = []
    if (post.category) filters.push(`category_id.eq.${post.category.id}`)
    if (post.tags.length > 0) {
      const links = unwrap(
        await supabase
          .from('post_tags')
          .select('post_id')
          .in(
            'tag_id',
            post.tags.map((tag) => tag.id),
          )
          .limit(200),
      ) as { post_id: string }[]
      const ids = [...new Set(links.map((link) => link.post_id))].filter((id) => id !== post.id)
      if (ids.length > 0) filters.push(`id.in.(${ids.join(',')})`)
    }
    if (filters.length === 0) return []
    // Like the public lists: authors and admins can read hidden posts (D49), readers never see them here.
    let query = supabase
      .from('posts')
      .select(SUMMARY)
      .eq('status', 'published')
      .is('hidden_at', null)
    const cutoff = await scheduledCutoff()
    if (cutoff) query = query.lte('published_at', cutoff)
    const rows = unwrap(
      await query
        .neq('id', post.id)
        .or(filters.join(','))
        .order('published_at', { ascending: false })
        .limit(3),
    ) as unknown as PostRow[]
    return rows.map(toSummary)
  },

  /** Counted at most once per visitor address, post and hour by the database. */
  async recordView(slug: string): Promise<void> {
    unwrap(await supabase.rpc('record_post_view', { p_post_slug: slug }))
  },

  async liked(postId: string): Promise<boolean> {
    const rows = unwrap(
      await supabase.from('post_likes').select('post_id').eq('post_id', postId),
    ) as unknown[]
    return rows.length > 0
  },

  async setLiked(postId: string, liked: boolean): Promise<void> {
    if (liked) unwrap(await supabase.from('post_likes').insert({ post_id: postId }))
    else unwrap(await supabase.from('post_likes').delete().eq('post_id', postId))
  },

  // Bookmarks (D42): RLS limits every query to the caller's own rows.
  async bookmarked(postId: string): Promise<boolean> {
    const rows = unwrap(
      await supabase.from('bookmarks').select('post_id').eq('post_id', postId),
    ) as unknown[]
    return rows.length > 0
  },

  async setBookmarked(postId: string, on: boolean): Promise<void> {
    if (on) unwrap(await supabase.from('bookmarks').insert({ post_id: postId }))
    else unwrap(await supabase.from('bookmarks').delete().eq('post_id', postId))
  },

  /** The caller's saved posts, newest bookmark first; posts no longer live are skipped. */
  async bookmarks(page = 1): Promise<Page<PostSummary>> {
    const result = await supabase
      .from('bookmarks')
      .select(`created_at, post:posts(${SUMMARY})`, { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(...range(page))
    const pageOf = toPage(result, page, (row: { post: PostRow | null }) => row.post)
    return {
      ...pageOf,
      items: pageOf.items.filter((row): row is PostRow => row !== null).map(toSummary),
    }
  },

  async report(target: ReportTarget, reason: string): Promise<void> {
    unwrap(
      await supabase.rpc('report_content', {
        p_post_id: 'postId' in target ? target.postId : null,
        p_comment_id: 'commentId' in target ? target.commentId : null,
        p_reason: reason,
      }),
    )
  },

  async comments(slug: string): Promise<Comment[]> {
    const rows = unwrap(
      await supabase
        .from('comments')
        .select(
          'id, parent_id, author_name, content, created_at, masked, client_hint, posts!inner(slug)',
        )
        .eq('posts.slug', slug)
        .eq('status', 'approved')
        .order('created_at', { ascending: true }),
    ) as PublicCommentRow[]
    return rows.map(toComment)
  },

  async submitComment(
    slug: string,
    body: { authorName: string; content: string; parentId?: string },
  ): Promise<{ id: string; status: CommentStatus }> {
    const id = unwrap(
      await supabase.rpc('submit_comment', {
        p_post_slug: slug,
        p_author_name: body.authorName,
        p_content: body.content,
        p_parent_id: body.parentId ?? null,
      }),
    ) as string
    return { id, status: 'APPROVED' }
  },

  async terms(kind: TermKind): Promise<Term[]> {
    return unwrap(await supabase.from(kind).select(TERM).order('name')) as Term[]
  },
}

// ---------------------------------------------------------------------------
// Auth: OAuth 2 (Google, GitHub) through Supabase Auth; the first sign-in creates the account
// ---------------------------------------------------------------------------

export const authApi = {
  /** Redirects the browser to the provider; it comes back to /auth/callback. */
  async signInWithProvider(provider: OAuthProvider): Promise<void> {
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}auth/callback` },
    })
    if (error) throw new ApiError(error.status ?? 400, error.message)
  },

  async signInWithPassword(email: string, password: string): Promise<void> {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw new ApiError(error.status ?? 401, 'Email hoặc mật khẩu không đúng.')
  },

  async logout(): Promise<void> {
    await supabase.auth.signOut()
  },

  /** The signed-in user with their profile and admin flag, or null when signed out. */
  async currentUser(): Promise<User | null> {
    const { data } = await supabase.auth.getSession()
    const user = data.session?.user
    if (!user) return null
    const [profile, isAdmin, suspended] = await Promise.all([
      supabase.from('profiles').select(`${PROFILE}, bio`).eq('id', user.id).maybeSingle(),
      supabase.rpc('get_my_admin_status'),
      supabase.rpc('get_my_suspension_status'),
    ])
    const row = profile.data as ProfileRow | null
    return {
      id: user.id,
      email: user.email ?? '',
      name: row?.display_name ?? user.email ?? 'Thành viên',
      avatarUrl: row ? avatarOf(row) : null,
      bio: row?.bio ?? null,
      avatarPath: row?.avatar_path ?? null,
      providerAvatarUrl: row?.avatar_url ?? null,
      isAdmin: isAdmin.data === true,
      suspended: suspended.data === true,
    }
  },

  /** `previousAvatarPath` is deleted from Storage once the profile no longer uses it. */
  async updateProfile(
    userId: string,
    body: ProfileInput,
    previousAvatarPath: string | null,
  ): Promise<void> {
    const rows = unwrap(
      await supabase
        .from('profiles')
        .update({ display_name: body.name, bio: body.bio, avatar_path: body.avatarPath })
        .eq('id', userId)
        .select('id'),
    ) as unknown[]
    if (rows.length === 0) throw new ApiError(403, 'Bạn không có quyền sửa hồ sơ này.')
    if (previousAvatarPath !== body.avatarPath) await removeImage(previousAvatarPath)
  },
}

// ---------------------------------------------------------------------------
// Writing and moderation (authors see their own content; admins see everything)
// ---------------------------------------------------------------------------

function toPostRow(body: PostInput) {
  return {
    title: body.title,
    excerpt: body.excerpt ?? null,
    content: body.content,
    cover_image_path: body.coverImagePath ?? null,
    status: body.status === 'PUBLISHED' ? 'published' : 'draft',
    category_id: body.categoryId,
    ...(body.seriesId !== undefined
      ? {
          series_id: body.seriesId,
          series_order: body.seriesId ? (body.seriesOrder ?? null) : null,
        }
      : {}),
    // null lets the database stamp the publish time; omitted keeps the stored one.
    ...(body.publishedAt !== undefined ? { published_at: body.publishedAt } : {}),
    // An omitted slug keeps the stored one; on insert the database generates it from the title.
    ...(body.slug ? { slug: body.slug } : {}),
  }
}

async function setPostTags(postId: string, tagIds: string[]) {
  unwrap(await supabase.from('post_tags').delete().eq('post_id', postId))
  if (tagIds.length > 0) {
    unwrap(
      await supabase
        .from('post_tags')
        .insert(tagIds.map((tagId) => ({ post_id: postId, tag_id: tagId }))),
    )
  }
}

export const adminApi = {
  /** `authorId` limits the list to one author; omit it (admins only) to list every post. */
  async posts({
    page = 1,
    status,
    authorId,
  }: {
    page?: number
    status?: PostStatus
    authorId?: string
  }) {
    let query = supabase.from('posts').select(ADMIN_POST, { count: 'exact' })
    if (authorId) query = query.eq('author_id', authorId)
    if (status) query = query.eq('status', status.toLowerCase())
    const result = await query.order('updated_at', { ascending: false }).range(...range(page))
    return toPage(result, page, toAdminPost)
  },

  async post(id: string): Promise<AdminPost> {
    const row = unwrap(
      await supabase.from('posts').select(ADMIN_POST).eq('id', id).maybeSingle(),
    ) as PostRow | null
    return row ? toAdminPost(row) : notFound()
  },

  async createPost(body: PostInput): Promise<AdminPost> {
    // The database sets author_id to the caller.
    const { id } = unwrap(
      await supabase.from('posts').insert(toPostRow(body)).select('id').single(),
    ) as { id: string }
    await setPostTags(id, body.tagIds)
    return adminApi.post(id)
  },

  // RLS hides rows the caller may not change, so "no row changed" means "not allowed" (D38).
  async updatePost(id: string, body: PostInput): Promise<AdminPost> {
    const before = unwrap(
      await supabase.from('posts').select('cover_image_path').eq('id', id).maybeSingle(),
    ) as { cover_image_path: string | null } | null
    const rows = unwrap(
      await supabase.from('posts').update(toPostRow(body)).eq('id', id).select('id'),
    ) as unknown[]
    if (rows.length === 0) throw new ApiError(403, 'Chỉ tác giả mới sửa được bài này.')
    if (before?.cover_image_path !== (body.coverImagePath ?? null)) {
      await removeImage(before?.cover_image_path)
    }
    await setPostTags(id, body.tagIds)
    return adminApi.post(id)
  },

  /** Admins only (D49): hides a post from everyone but its author and admins, or shows it again. */
  async setHidden(id: string, hidden: boolean): Promise<void> {
    unwrap(await supabase.rpc('admin_set_hidden', { p_post: id, p_hidden: hidden }))
  },

  async deletePost(id: string): Promise<void> {
    const rows = unwrap(
      await supabase.from('posts').delete().eq('id', id).select('id, cover_image_path'),
    ) as { cover_image_path: string | null }[]
    if (rows.length === 0) throw new ApiError(403, 'Bạn không có quyền xoá bài này.')
    await removeImage(rows[0].cover_image_path)
  },

  async createTerm(kind: TermKind, name: string): Promise<Term> {
    return unwrap(await supabase.from(kind).insert({ name }).select(TERM).single()) as Term
  },

  async updateTerm(kind: TermKind, id: string, name: string): Promise<Term> {
    return unwrap(
      await supabase.from(kind).update({ name }).eq('id', id).select(TERM).single(),
    ) as Term
  },

  async deleteTerm(kind: TermKind, id: string): Promise<void> {
    unwrap(await supabase.from(kind).delete().eq('id', id))
  },

  /** `postAuthorId` limits the queue to comments on that author's posts. */
  async comments({
    page = 1,
    status,
    postAuthorId,
  }: {
    page?: number
    status?: CommentStatus
    postAuthorId?: string
  }) {
    let query = supabase.from('comments').select(ADMIN_COMMENT, { count: 'exact' })
    if (postAuthorId) query = query.eq('post.author_id', postAuthorId)
    if (status) query = query.eq('status', status.toLowerCase())
    const result = await query.order('created_at', { ascending: false }).range(...range(page))
    return toPage(result, page, toAdminComment)
  },

  async moderateComment(id: string, status: CommentStatus): Promise<AdminComment> {
    const row = unwrap(
      await supabase
        .from('comments')
        .update({ status: status.toLowerCase() })
        .eq('id', id)
        .select(ADMIN_COMMENT)
        .single(),
    ) as CommentRow
    return toAdminComment(row)
  },

  /** Full address and device of a commenter; empty for anyone but admins and the post's author (D50). */
  async commentClient(id: string): Promise<CommentClient | null> {
    const rows = unwrap(await supabase.rpc('comment_client', { p_comment: id })) as {
      client: string
      user_agent: string | null
      blocked: boolean
    }[]
    const row = rows[0]
    return row ? { client: row.client, userAgent: row.user_agent, blocked: row.blocked } : null
  },

  async blockCommentClient(commentId: string, blocked: boolean, reason?: string): Promise<void> {
    unwrap(
      await supabase.rpc('admin_block_client', {
        p_comment: commentId,
        p_blocked: blocked,
        p_reason: reason ?? null,
      }),
    )
  },

  async unblockClient(client: string): Promise<void> {
    unwrap(await supabase.rpc('admin_unblock_client', { p_client: client }))
  },

  async blockedClients(): Promise<BlockedClient[]> {
    const rows = unwrap(await supabase.rpc('admin_list_blocked_clients')) as {
      client: string
      reason: string | null
      blocked_at: string
      comment_count: number
    }[]
    return rows.map((row) => ({
      client: row.client,
      reason: row.reason,
      blockedAt: row.blocked_at,
      commentCount: Number(row.comment_count),
    }))
  },

  async bannedWords(): Promise<string[]> {
    const rows = unwrap(await supabase.from('banned_words').select('word').order('word')) as {
      word: string
    }[]
    return rows.map((row) => row.word)
  },

  /** Stored accent-folded and lower case, the way the database matches them. */
  async addBannedWord(word: string): Promise<void> {
    unwrap(await supabase.from('banned_words').insert({ word: foldVi(word.trim()) }))
  },

  async removeBannedWord(word: string): Promise<void> {
    unwrap(await supabase.from('banned_words').delete().eq('word', word))
  },

  /** The caller's own series (D47). */
  async mySeries(): Promise<Series[]> {
    const id = await currentUserId()
    const rows = unwrap(
      await supabase.from('series').select(SERIES).eq('author_id', id).order('title'),
    ) as SeriesRow[]
    return rows.map(toSeries)
  },

  async createSeries(title: string): Promise<Series> {
    const row = unwrap(
      await supabase.from('series').insert({ title: title.trim() }).select(SERIES).single(),
    ) as SeriesRow
    return toSeries(row)
  },

  /** Every post filed under one of the caller's series, drafts included, to number the next part. */
  async seriesParts(seriesId: string): Promise<{ id: string; order: number | null }[]> {
    const rows = unwrap(
      await supabase.from('posts').select('id, series_order').eq('series_id', seriesId),
    ) as { id: string; series_order: number | null }[]
    return rows.map((row) => ({ id: row.id, order: row.series_order }))
  },

  async deleteComment(id: string): Promise<void> {
    unwrap(await supabase.from('comments').delete().eq('id', id))
  },

  async stats(user: User): Promise<DashboardStats> {
    const mine = () =>
      supabase.from('posts').select('id', { count: 'exact', head: true }).eq('author_id', user.id)
    const [posts, drafts, totals, sitePosts, members, openReports] = await Promise.all([
      count(mine()),
      count(mine().eq('status', 'draft')),
      supabase
        .from('post_stats')
        .select('view_count, like_count, post:posts!inner(author_id)')
        .eq('post.author_id', user.id),
      user.isAdmin
        ? count(supabase.from('posts').select('id', { count: 'exact', head: true }))
        : Promise.resolve(0),
      user.isAdmin
        ? count(supabase.from('profiles').select('id', { count: 'exact', head: true }))
        : Promise.resolve(0),
      user.isAdmin
        ? count(
            supabase
              .from('reports')
              .select('id', { count: 'exact', head: true })
              .eq('status', 'open'),
          )
        : Promise.resolve(0),
    ])
    const rows = unwrap(totals) as { view_count: number; like_count: number }[]
    return {
      posts,
      drafts,
      views: rows.reduce((sum, row) => sum + Number(row.view_count), 0),
      likes: rows.reduce((sum, row) => sum + Number(row.like_count), 0),
      site: user.isAdmin ? { posts: sitePosts, members, openReports } : null,
    }
  },

  async reports({ page = 1, status }: { page?: number; status?: ReportStatus }) {
    let query = supabase.from('reports').select(REPORT, { count: 'exact' })
    if (status) query = query.eq('status', status.toLowerCase())
    const result = await query.order('created_at', { ascending: false }).range(...range(page))
    return toPage(result, page, toReport)
  },

  async setReportStatus(id: string, status: ReportStatus): Promise<void> {
    const open = status === 'OPEN'
    unwrap(
      await supabase
        .from('reports')
        .update({
          status: status.toLowerCase(),
          resolved_at: open ? null : now(),
          resolved_by: open ? null : await currentUserId(),
        })
        .eq('id', id),
    )
  },

  async members({ page = 1, q }: { page?: number; q?: string }): Promise<Page<Member>> {
    const rows = unwrap(
      await supabase.rpc('admin_list_users', { p_query: q?.trim() || null, p_page: page }),
    ) as {
      id: string
      display_name: string
      avatar_url: string | null
      avatar_path: string | null
      email: string | null
      created_at: string
      post_count: number
      is_admin: boolean
      suspended_at: string | null
      suspended_reason: string | null
      total: number
    }[]
    return {
      items: rows.map((row) => ({
        id: row.id,
        name: row.display_name,
        avatarUrl: avatarOf(row),
        email: row.email ?? '',
        createdAt: row.created_at,
        postCount: Number(row.post_count),
        isAdmin: row.is_admin,
        suspendedAt: row.suspended_at,
        suspendedReason: row.suspended_reason,
      })),
      total: Number(rows[0]?.total ?? 0),
      page,
      limit: MEMBERS_PAGE_SIZE,
    }
  },

  async setSuspended(userId: string, suspended: boolean, reason?: string): Promise<void> {
    unwrap(
      await supabase.rpc('admin_set_suspended', {
        p_user: userId,
        p_suspended: suspended,
        p_reason: reason ?? null,
      }),
    )
  },

  /**
   * Compresses the image in the browser, then stores it as `<user_id>/<uuid>.<ext>`
   * in the public bucket (users may only write inside their own folder).
   */
  async upload(
    file: File,
    shape: ImageShape = 'cover',
    crop?: CropRect,
  ): Promise<{ path: string; url: string | null }> {
    const target = await currentUploadTarget()
    const [image, userId] = await Promise.all([prepareImage(file, shape, crop), currentUserId()])
    if (target === 'r2' || target === 'drive') {
      const ref = await uploadThroughFunctions(image)
      return { path: ref, url: postImageUrl(ref) }
    }
    const path = `${userId}/${crypto.randomUUID()}.${image.extension}`
    const { error } = await supabase.storage.from(POST_IMAGES_BUCKET).upload(path, image.blob, {
      contentType: image.contentType,
      cacheControl: '31536000',
      upsert: false,
    })
    if (error) throw new ApiError(400, `Tải ảnh thất bại: ${error.message}`)
    return { path, url: postImageUrl(path) }
  },

  /** Where new uploads go (admin setting `upload_target`). */
  uploadTarget: currentUploadTarget,

  /** Admins only (RLS): changes where new uploads go. Existing images keep their references. */
  async setUploadTarget(target: UploadTarget): Promise<void> {
    const rows = unwrap(
      await supabase
        .from('site_settings')
        .update({ value: target, updated_at: new Date().toISOString() })
        .eq('key', 'upload_target')
        .select('key'),
    ) as unknown[]
    if (rows.length === 0) throw new ApiError(403, 'Chỉ quản trị viên mới đổi được nơi lưu ảnh.')
  },
}

// ---------------------------------------------------------------------------
// Member chat (PLAN-20261125-chat): shared room (thread null) and private threads.
// Access rules live in supabase/migrations/20261125170000_chat.sql.
// ---------------------------------------------------------------------------

const MESSAGE = `id, thread_id, user_id, content, masked, created_at, author:profiles!messages_user_id_fkey(${PROFILE})`

interface MessageRow {
  id: string
  thread_id: string | null
  user_id: string
  content: string
  masked: boolean
  created_at: string
  author: ProfileRow | null
}

interface InboxRow {
  thread_id: string
  peer_id: string
  peer_name: string
  peer_avatar: string | null
  last_message_at: string | null
  unread: number
  blocked: boolean
}

function toMessage(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    threadId: row.thread_id,
    userId: row.user_id,
    content: row.content,
    masked: row.masked,
    createdAt: row.created_at,
    author: toAuthor(row.author),
  }
}

export const chatApi = {
  /** Newest `CHAT_PAGE` messages of the room or a thread, oldest first; `before` pages upwards. */
  async messages(threadId: string | null, before?: string): Promise<ChatMessage[]> {
    let query = supabase
      .from('messages')
      .select(MESSAGE)
      .order('created_at', { ascending: false })
      .limit(CHAT_PAGE)
    query = threadId === null ? query.is('thread_id', null) : query.eq('thread_id', threadId)
    if (before) query = query.lt('created_at', before)
    const rows = unwrap(await query) as unknown as MessageRow[]
    return rows.map(toMessage).reverse()
  },

  /** One message with its author (used after a realtime insert, which carries no join). */
  async message(id: string): Promise<ChatMessage | null> {
    const row = unwrap(
      await supabase.from('messages').select(MESSAGE).eq('id', id).maybeSingle(),
    ) as unknown as MessageRow | null
    return row ? toMessage(row) : null
  },

  async send(threadId: string | null, content: string): Promise<ChatMessage> {
    const row = unwrap(
      await supabase
        .from('messages')
        .insert({ thread_id: threadId, content })
        .select(MESSAGE)
        .single(),
    ) as unknown as MessageRow
    return toMessage(row)
  },

  async remove(id: string): Promise<void> {
    unwrap(await supabase.from('messages').delete().eq('id', id))
  },

  async openDm(userId: string): Promise<string> {
    return unwrap(await supabase.rpc('open_dm', { p_user: userId })) as string
  },

  async markRead(threadId: string): Promise<void> {
    unwrap(await supabase.rpc('mark_thread_read', { p_thread: threadId }))
  },

  async inbox(): Promise<DmThread[]> {
    const rows = unwrap(await supabase.rpc('dm_inbox')) as InboxRow[]
    return rows.map((row) => ({
      id: row.thread_id,
      peer: { id: row.peer_id, name: row.peer_name, avatarUrl: row.peer_avatar },
      lastMessageAt: row.last_message_at,
      unread: Number(row.unread),
      blocked: row.blocked,
    }))
  },

  /** Members to start a thread with: name search over profiles, excluding the caller. */
  async members(query: string, excludeId: string): Promise<Author[]> {
    let request = supabase
      .from('profiles')
      .select(PROFILE)
      .neq('id', excludeId)
      .order('display_name')
      .limit(20)
    if (query.trim())
      request = request.ilike('display_name', `%${query.trim().replace(/[%_]/g, '')}%`)
    const rows = unwrap(await request) as unknown as ProfileRow[]
    return rows.map((row) => toAuthor(row) as Author)
  },

  async blocks(): Promise<string[]> {
    const rows = unwrap(await supabase.from('user_blocks').select('blocked')) as {
      blocked: string
    }[]
    return rows.map((row) => row.blocked)
  },

  async block(userId: string): Promise<void> {
    unwrap(await supabase.from('user_blocks').insert({ blocked: userId }))
  },

  async unblock(userId: string): Promise<void> {
    unwrap(await supabase.from('user_blocks').delete().eq('blocked', userId))
  },
}
