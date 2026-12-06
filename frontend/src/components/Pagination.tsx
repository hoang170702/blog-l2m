import { useLang } from '../lib/i18n'

export function Pagination({
  page,
  total,
  limit,
  onChange,
}: {
  page: number
  total: number
  limit: number
  onChange: (page: number) => void
}) {
  const { t } = useLang()
  const pages = Math.max(1, Math.ceil(total / limit))
  if (pages <= 1) return null
  return (
    <nav className="mt-10 flex items-center justify-center gap-4" aria-label={t('Phân trang')}>
      <button
        className="btn-ghost disabled:pointer-events-none disabled:opacity-40"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        {t('← Trước')}
      </button>
      <span className="text-sm font-semibold text-muted">
        {t('Trang {page}/{total}', { page, total: pages })}
      </span>
      <button
        className="btn-ghost disabled:pointer-events-none disabled:opacity-40"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        {t('Sau →')}
      </button>
    </nav>
  )
}
