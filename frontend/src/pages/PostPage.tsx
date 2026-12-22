import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ApiError } from '../api/client'
import { adminApi, publicApi } from '../api/endpoints'
import type { PostDetail, PostSeries } from '../api/types'
import { useAuth } from '../auth/AuthContext'
import { Markdown } from '../components/Markdown'
import { AuthorChip, TagList } from '../components/PostCard'
import { ReaderDock } from '../components/ReaderDock'
import { TranslationNotice } from '../components/TranslationNotice'
import { useTranslatedPost } from '../lib/useTranslatedPost'
import { ReportButton } from '../components/ReportButton'
import { ShareButtons } from '../components/ShareButtons'
import { Avatar } from '../components/UserMenu'
import { ErrorMessage, Spinner } from '../components/Status'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { formatDate } from '../lib/format'
import { readingMinutes } from '../lib/headings'
import { CommentSection } from './CommentSection'
import { NotFoundPage } from './NotFoundPage'
import { useLang } from '../lib/i18n'

export function PostPage() {
  const { slug = '' } = useParams()
  const {
    data: post,
    error,
    isPending,
    refetch,
  } = useQuery({
    queryKey: ['post', slug],
    queryFn: () => publicApi.post(slug),
  })
  useRecordView(post ? slug : null)

  if (isPending) return <Spinner />
  if (error instanceof ApiError && error.status === 404) return <NotFoundPage />
  if (error) return <ErrorMessage error={error} onRetry={() => void refetch()} />
  return <LoadedPost post={post} />
}

function LoadedPost({ post: original }: { post: PostDetail }) {
  const { user } = useAuth()
  const { t, lang } = useLang()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const slug = original.slug
  // In EN the title, excerpt and body are machine-translated on demand (D3); nothing is stored.
  const { shown: post, state: translation } = useTranslatedPost(original, lang)
  useDocumentTitle(post.title)

  const remove = useMutation({
    mutationFn: (id: string) => adminApi.deletePost(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['posts'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-posts'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] }),
      ])
      queryClient.removeQueries({ queryKey: ['post', slug] })
      navigate('/', { replace: true })
    },
  })

  const isAuthor = Boolean(user) && post.author?.id === user?.id
  // The author and admins may delete a post (D38); only the author edits it.
  const canDelete = isAuthor || Boolean(user?.isAdmin)

  return (
    <article className="mx-auto max-w-3xl">
      <Link to="/" className="text-sm font-semibold text-muted transition hover:text-primary">
        {t('← Tất cả bài viết')}
      </Link>
      {post.hiddenAt && (
        <p
          role="status"
          className="mt-6 rounded-2xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm font-semibold text-warning"
        >
          {t(
            'Bài này đã bị ẩn bởi quản trị viên từ {date}. Chỉ bạn và quản trị viên còn xem được.',
            {
              date: formatDate(post.hiddenAt, lang),
            },
          )}
        </p>
      )}
      <header className="mt-6 mb-8">
        <div className="meta flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-muted">
          {post.category && (
            // The wrapper carries the meta-row dot, so it sits after the pill and not inside it.
            <span>
              <Link
                to={`/category/${post.category.slug}`}
                className="rounded-full bg-secondary-soft px-3 py-1 text-xs text-secondary-dark transition hover:bg-secondary hover:text-ink"
              >
                {post.category.name}
              </Link>
            </span>
          )}
          <span>{formatDate(post.publishedAt, lang)}</span>
          <span>{t('{n} phút đọc', { n: readingMinutes(post.content) })}</span>
          <span>{t('{n} lượt xem', { n: post.views })}</span>
          {canDelete && (
            <span className="ml-auto flex gap-3">
              {isAuthor && (
                <Link to={`/write/${post.id}`} className="text-primary hover:underline">
                  {t('✎ Sửa bài')}
                </Link>
              )}
              {canDelete && (
                <button
                  type="button"
                  disabled={remove.isPending}
                  onClick={() => {
                    if (confirm(t('Xoá bài “{title}”? Không thể hoàn tác.', { title: post.title })))
                      remove.mutate(post.id)
                  }}
                  className="text-danger hover:underline"
                >
                  {t('Xoá bài')}
                </button>
              )}
            </span>
          )}
        </div>
        {remove.isError && (
          <div className="mt-4">
            <ErrorMessage error={remove.error} />
          </div>
        )}
        <h1 className="mt-4 text-4xl leading-tight font-extrabold md:text-5xl">{post.title}</h1>
        {post.excerpt && <p className="mt-4 text-lg text-muted">{post.excerpt}</p>}
        {post.author && (
          <div className="mt-6 flex items-center gap-3">
            <Avatar user={post.author} size="h-10 w-10" />
            <span className="text-sm">
              <span className="text-muted">{t('Viết bởi')} </span>
              <Link to={`/u/${post.author.id}`} className="font-bold hover:text-primary">
                {post.author.name}
              </Link>
            </span>
          </div>
        )}
      </header>
      <ReaderDock title={original.title} markdown={original.content} />
      <TranslationNotice state={translation} />
      {post.coverImageUrl && (
        <img
          src={post.coverImageUrl}
          alt=""
          className="mb-10 aspect-video w-full rounded-3xl object-cover shadow-glow"
        />
      )}
      {post.series && <SeriesNav series={post.series} current={post.slug} />}
      <PostBody post={post} />
      {post.series && <SeriesNav series={post.series} current={post.slug} compact />}
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <LikeButton post={post} />
        <BookmarkButton post={post} />
        <ShareButtons title={post.title} />
        <span className="ml-auto">
          <ReportButton target={{ postId: post.id }} label="Báo cáo bài viết" />
        </span>
      </div>
      <RelatedPosts post={post} />
      <CommentSection slug={slug} />
    </article>
  )
}

/** Counts one view per browser tab session; the database also dedupes per address and hour. */
function useRecordView(slug: string | null) {
  useEffect(() => {
    if (!slug) return
    const key = `viewed:${slug}`
    if (sessionStorage.getItem(key)) return
    sessionStorage.setItem(key, '1')
    publicApi.recordView(slug).catch(() => undefined)
  }, [slug])
}

function PostBody({ post }: { post: PostDetail }) {
  const { t } = useLang()
  const contentRef = useRef<HTMLDivElement>(null)
  const [toc, setToc] = useState<{ id: string; text: string; level: number }[]>([])

  // Headings get their ids while rendering (lib/headings.ts); read them back from the DOM.
  useEffect(() => {
    const headings = contentRef.current?.querySelectorAll<HTMLElement>('h2[id], h3[id]') ?? []
    setToc(
      Array.from(headings, (heading) => ({
        id: heading.id,
        text: heading.textContent ?? '',
        level: heading.tagName === 'H3' ? 3 : 2,
      })),
    )
  }, [post.content])

  return (
    <div className="card px-6 py-8 sm:px-10">
      {toc.length >= 2 && (
        <nav aria-label={t('Mục lục')} className="mb-8 rounded-2xl bg-canvas p-5 text-sm">
          <p className="mb-2 font-bold">{t('Mục lục')}</p>
          <ol className="space-y-1">
            {toc.map((item) => (
              <li key={item.id} className={item.level === 3 ? 'pl-4' : ''}>
                <a href={`#${item.id}`} className="text-muted transition hover:text-primary">
                  {item.text}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      )}
      <div ref={contentRef} className="reader">
        <Markdown>{post.content}</Markdown>
      </div>
      <div className="mt-8 border-t border-line pt-6">
        <TagList tags={post.tags} />
      </div>
    </div>
  )
}

function LikeButton({ post }: { post: PostDetail }) {
  const { user } = useAuth()
  const { t } = useLang()
  const queryClient = useQueryClient()
  const likedKey = ['liked', post.id, user?.id]
  const liked = useQuery({
    queryKey: likedKey,
    queryFn: () => publicApi.liked(post.id),
    enabled: Boolean(user),
  })
  const toggle = useMutation({
    mutationFn: (next: boolean) => publicApi.setLiked(post.id, next),
    onSuccess: (_, next) => {
      queryClient.setQueryData(likedKey, next)
      return queryClient.invalidateQueries({ queryKey: ['post', post.slug] })
    },
  })
  const className =
    'inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm font-semibold transition hover:border-primary hover:text-primary'

  if (!user) {
    return (
      <Link
        to="/login"
        state={{ from: `/posts/${post.slug}` }}
        className={className}
        title={t('Đăng nhập để thích bài viết')}
      >
        ♡ {post.likes}
      </Link>
    )
  }
  const on = liked.data === true
  return (
    <span className="inline-flex items-center gap-3">
      <button
        type="button"
        aria-pressed={on}
        disabled={liked.isPending || toggle.isPending}
        onClick={() => toggle.mutate(!on)}
        className={`${className} ${on ? 'border-primary bg-primary-soft text-primary-dark' : ''}`}
      >
        {on ? '♥' : '♡'} {t('{n} lượt thích', { n: post.likes })}
      </button>
      {toggle.isError && <span className="text-sm text-danger">{toggle.error.message}</span>}
    </span>
  )
}

function BookmarkButton({ post }: { post: PostDetail }) {
  const { user } = useAuth()
  const { t } = useLang()
  const queryClient = useQueryClient()
  const key = ['bookmarked', post.id, user?.id]
  const saved = useQuery({
    queryKey: key,
    queryFn: () => publicApi.bookmarked(post.id),
    enabled: Boolean(user),
  })
  const toggle = useMutation({
    mutationFn: (next: boolean) => publicApi.setBookmarked(post.id, next),
    onSuccess: (_, next) => {
      queryClient.setQueryData(key, next)
      return queryClient.invalidateQueries({ queryKey: ['bookmarks'] })
    },
  })
  const className =
    'inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm font-semibold transition hover:border-primary hover:text-primary'

  if (!user) {
    return (
      <Link
        to="/login"
        state={{ from: `/posts/${post.slug}` }}
        className={className}
        title={t('Đăng nhập để lưu bài viết')}
      >
        {t('🔖 Lưu')}
      </Link>
    )
  }
  const on = saved.data === true
  return (
    <span className="inline-flex items-center gap-3">
      <button
        type="button"
        aria-pressed={on}
        disabled={saved.isPending || toggle.isPending}
        onClick={() => toggle.mutate(!on)}
        className={`${className} ${on ? 'border-primary bg-primary-soft text-primary-dark' : ''}`}
      >
        🔖 {on ? t('Đã lưu') : t('Lưu')}
      </button>
      {toggle.isError && <span className="text-sm text-danger">{toggle.error.message}</span>}
    </span>
  )
}

/** "Thuộc series X · Phần 2/5" with previous/next links (D47). */
function SeriesNav({
  series,
  current,
  compact = false,
}: {
  series: PostSeries
  current: string
  compact?: boolean
}) {
  const { t } = useLang()
  const index = series.parts.findIndex((part) => part.slug === current)
  const prev = index > 0 ? series.parts[index - 1] : null
  const next = index >= 0 && index < series.parts.length - 1 ? series.parts[index + 1] : null
  return (
    <nav
      aria-label={`Series ${series.title}`}
      className={`card flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-sm ${compact ? 'mt-6' : 'mb-6'}`}
    >
      <span className="text-muted">
        {t('Thuộc series')}{' '}
        <Link to={`/series/${series.slug}`} className="font-bold text-ink hover:text-primary">
          {series.title}
        </Link>
        {index >= 0 && <> {t('· Phần {i}/{n}', { i: index + 1, n: series.parts.length })}</>}
      </span>
      <span className="ml-auto flex gap-3 font-semibold">
        {prev && (
          <Link to={`/posts/${prev.slug}`} className="text-primary hover:underline">
            ← {compact ? prev.title : t('Phần trước')}
          </Link>
        )}
        {next && (
          <Link to={`/posts/${next.slug}`} className="text-primary hover:underline">
            {compact ? next.title : t('Phần sau')} →
          </Link>
        )}
      </span>
    </nav>
  )
}

function RelatedPosts({ post }: { post: PostDetail }) {
  const { t } = useLang()
  const related = useQuery({
    queryKey: ['related', post.id],
    queryFn: () => publicApi.related(post),
  })
  if (!related.data?.length) return null
  return (
    <section className="mt-12">
      <h2 className="mb-4 text-2xl font-extrabold">{t('Bài viết liên quan')}</h2>
      <ul className="grid gap-4 sm:grid-cols-3">
        {related.data.map((item) => (
          <li key={item.id} className="card overflow-hidden">
            <Link to={`/posts/${item.slug}`} className="group block">
              <div className="aspect-video bg-gradient-to-br from-primary-soft to-secondary-soft">
                {item.coverImageUrl && (
                  <img
                    src={item.coverImageUrl}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                )}
              </div>
              <p className="px-4 pt-4 leading-snug font-bold transition group-hover:text-primary">
                {item.title}
              </p>
            </Link>
            {item.author && (
              <div className="px-4 pt-2 pb-4 text-xs font-semibold">
                <AuthorChip author={item.author} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
