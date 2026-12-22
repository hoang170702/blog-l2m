import { Link } from 'react-router'
import type { PostSummary } from '../api/types'
import { formatDate } from '../lib/format'
import { Avatar } from './UserMenu'
import { useLang } from '../lib/i18n'

export function PostCard({ post }: { post: PostSummary }) {
  const { lang } = useLang()
  return (
    <article className="card group flex flex-col overflow-hidden transition duration-300 hover:border-primary/40 hover:shadow-glow">
      <Link
        to={`/posts/${post.slug}`}
        className="block aspect-video w-full shrink-0 overflow-hidden bg-gradient-to-br from-primary-soft to-secondary-soft"
        tabIndex={-1}
        aria-hidden="true"
      >
        {post.coverImageUrl ? (
          <img
            src={post.coverImageUrl}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="grid h-full w-full place-items-center font-display text-5xl font-extrabold text-primary/30">
            {post.title.charAt(0).toUpperCase()}
          </span>
        )}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-6">
        <div className="meta flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-muted">
          {post.category && (
            // The wrapper carries the meta-row dot, so it sits after the pill and not inside it.
            <span>
              <Link
                to={`/category/${post.category.slug}`}
                className="rounded-full bg-secondary-soft px-3 py-1 text-secondary-dark transition hover:bg-secondary hover:text-ink"
              >
                {post.category.name}
              </Link>
            </span>
          )}
          {post.author && <AuthorChip author={post.author} />}
          <span>{formatDate(post.publishedAt, lang)}</span>
        </div>
        <h2 className="font-display text-xl leading-tight font-bold text-pretty">
          <Link to={`/posts/${post.slug}`} className="transition hover:text-primary">
            {post.title}
          </Link>
        </h2>
        {post.excerpt && <p className="line-clamp-3 text-muted">{post.excerpt}</p>}
        <TagList tags={post.tags} />
      </div>
    </article>
  )
}

/** Small round avatar and name linking to the author page, for post cards and lists. */
export function AuthorChip({ author }: { author: NonNullable<PostSummary['author']> }) {
  return (
    <Link
      to={`/u/${author.id}`}
      className="inline-flex items-center gap-1.5 text-ink transition hover:text-primary"
    >
      <Avatar user={author} size="h-6 w-6" />
      <span className="truncate">{author.name}</span>
    </Link>
  )
}

export function TagList({ tags }: { tags: PostSummary['tags'] }) {
  if (tags.length === 0) return null
  return (
    <ul className="mt-auto flex flex-wrap gap-2 pt-1">
      {tags.map((tag) => (
        <li key={tag.id}>
          <Link to={`/tag/${tag.slug}`} className="pill">
            #{tag.name}
          </Link>
        </li>
      ))}
    </ul>
  )
}
