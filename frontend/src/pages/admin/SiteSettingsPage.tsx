import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { adminApi } from '../../api/endpoints'
import { ErrorMessage, Spinner } from '../../components/Status'
import { type UploadTarget } from '../../lib/imageRef'
import { useDocumentTitle } from '../../lib/useDocumentTitle'

const OPTIONS: Record<UploadTarget, string> = {
  supabase: 'Supabase Storage (mặc định)',
  r2: 'Cloudflare R2 (phục vụ tại /img/)',
  drive: 'Google Drive (dự phòng cuối, chậm hơn)',
}

/** Admin settings. Phase 1 has one: where new cover and avatar uploads are stored. */
export function SiteSettingsPage() {
  useDocumentTitle('Cài đặt')
  const queryClient = useQueryClient()
  const current = useQuery({
    queryKey: ['settings', 'upload_target'],
    queryFn: () => adminApi.uploadTarget(),
  })
  const [choice, setChoice] = useState<UploadTarget | null>(null)
  const selected = choice ?? current.data ?? 'supabase'

  const save = useMutation({
    mutationFn: (target: UploadTarget) => adminApi.setUploadTarget(target),
    onSuccess: () => {
      setChoice(null)
      return queryClient.invalidateQueries({ queryKey: ['settings', 'upload_target'] })
    },
  })

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Cài đặt</h1>
      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">Nơi lưu ảnh mới</h2>
        <p className="text-sm text-muted">
          Áp dụng cho ảnh bìa và ảnh đại diện tải lên sau này. Ảnh đã có giữ nguyên đường dẫn cũ.
        </p>
        {current.isPending ? (
          <Spinner />
        ) : current.isError ? (
          <ErrorMessage error={current.error} onRetry={() => void current.refetch()} />
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex min-w-64 flex-col gap-1 text-sm">
              <span className="font-medium">Đích tải lên</span>
              <select
                className="rounded-xl border border-line bg-surface px-3 py-2"
                value={selected}
                onChange={(event) => setChoice(event.target.value as UploadTarget)}
              >
                {(Object.keys(OPTIONS) as UploadTarget[]).map((target) => (
                  <option key={target} value={target}>
                    {OPTIONS[target]}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn-primary"
              disabled={selected === current.data || save.isPending}
              onClick={() => save.mutate(selected)}
            >
              Lưu
            </button>
          </div>
        )}
        {selected === 'drive' && (
          <p className="rounded-lg bg-warning-soft p-3 text-sm text-ink">
            Google Drive là nơi lưu cuối cùng: khi Supabase và R2 đã đầy. Ảnh tải lên sẽ chậm hơn,
            và đường dẫn qua Google có thể bị giới hạn tốc độ.
          </p>
        )}
        {save.error && <ErrorMessage error={save.error} />}
      </section>
    </div>
  )
}
