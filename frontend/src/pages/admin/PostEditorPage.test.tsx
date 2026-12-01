import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import type { User } from '../../api/types'
import { AuthProvider, useAuth } from '../../auth/AuthContext'
import { PostEditorPage } from './PostEditorPage'

const api = vi.hoisted(() => ({
  currentUser: vi.fn(),
  mySeries: vi.fn(),
  seriesParts: vi.fn(),
  createSeries: vi.fn(),
}))

vi.mock('../../api/endpoints', () => ({
  authApi: { currentUser: api.currentUser },
  publicApi: { terms: async () => [] },
  adminApi: {
    mySeries: api.mySeries,
    seriesParts: api.seriesParts,
    createSeries: api.createSeries,
  },
}))
vi.mock('../../lib/supabase', () => ({
  postImageUrl: (path: string) => path,
  supabase: {
    auth: {
      onAuthStateChange: (callback: (event: string) => void) => {
        setTimeout(() => callback('INITIAL_SESSION'), 0)
        return { data: { subscription: { unsubscribe() {} } } }
      },
    },
  },
}))

const lan: User = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'lan@test.local',
  name: 'Lan',
  avatarUrl: null,
  isAdmin: false,
  suspended: false,
  bio: null,
  avatarPath: null,
  providerAvatarUrl: null,
}

const postgres = {
  id: 's-postgres',
  title: 'Học Postgres',
  slug: 'hoc-postgres',
  description: null,
  authorId: lan.id,
}

// The app only routes signed-in users to the editor.
function SignedIn() {
  return useAuth().user ? <PostEditorPage /> : null
}

function renderEditor() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter([{ path: '/write', element: <SignedIn /> }], {
    initialEntries: ['/write'],
  })
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  api.currentUser.mockResolvedValue(lan)
  api.mySeries.mockResolvedValue([postgres])
})

describe('PostEditorPage series', () => {
  it('numbers a post as the next part of the picked series', async () => {
    // A gap and a draft without a number: the next part follows the highest number.
    api.seriesParts.mockResolvedValue([
      { id: 'p1', order: 1 },
      { id: 'p2', order: 3 },
      { id: 'p3', order: null },
    ])
    renderEditor()
    const user = userEvent.setup()

    await screen.findByRole('option', { name: 'Học Postgres' })
    await user.selectOptions(screen.getByLabelText('Series'), 'Học Postgres')

    expect(await screen.findByLabelText('Thứ tự trong series')).toHaveValue(4)
    expect(screen.getByText('Series đã có 3 bài khác (số 1, 3).')).toBeInTheDocument()
    expect(api.seriesParts).toHaveBeenCalledWith('s-postgres')
  })

  it('numbers a post in a newly created series as part 1', async () => {
    api.seriesParts.mockResolvedValue([])
    api.createSeries.mockResolvedValue({ ...postgres, id: 's-new', title: 'Mới', slug: 'moi' })
    renderEditor()
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Tên series mới'), 'Mới')
    await user.click(screen.getByRole('button', { name: 'Tạo' }))

    expect(await screen.findByLabelText('Thứ tự trong series')).toHaveValue(1)
    expect(screen.getByText('Series chưa có bài nào khác.')).toBeInTheDocument()
  })
})
