import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { App } from '../App'
import { renderWithProviders } from '../test/render'

vi.mock('../api/endpoints', async () => ({
  chatApi: (await import('../test/chat')).chatApiMock,
  publicApi: {},
  authApi: { currentUser: vi.fn().mockResolvedValue(null) },
}))
vi.mock('../lib/supabase', async () => ({
  RSS_URL: 'https://db.example/functions/v1/feed/rss.xml',
  supabase: {
    ...(await import('../test/chat')).realtimeMock,
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
  },
}))

/** Net pay as digits, whatever separator the locale uses. */
const net = async () => {
  const heading = await screen.findByRole('heading', { name: 'Lương net mỗi tháng' })
  return heading.nextElementSibling?.textContent?.replace(/\D/g, '')
}

describe('salary page', () => {
  beforeEach(() => localStorage.clear())

  it('shows the net salary while typing and follows every option', async () => {
    const user = userEvent.setup()
    renderWithProviders(<App />, { route: '/tinh-luong' })
    const gross = await screen.findByLabelText('Lương gross mỗi tháng')
    expect(screen.queryByRole('heading', { name: 'Lương net mỗi tháng' })).toBeNull()

    await user.selectOptions(screen.getByLabelText('Quy định áp dụng'), '2026-07')
    await user.type(gross, '120000000')
    expect((gross as HTMLInputElement).value).toBe('120.000.000')
    await user.click(screen.getByRole('radio', { name: 'Vùng IV' }))
    expect(await net()).toBe('94267100')

    await user.selectOptions(screen.getByLabelText('Số người phụ thuộc'), '1')
    expect(await net()).toBe('96127100')

    await user.click(screen.getByRole('radio', { name: 'Mức khác' }))
    expect(screen.getByText('Nhập mức lương đóng bảo hiểm để xem kết quả.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Mức lương ghi trên hồ sơ bảo hiểm'), '3000000')
    expect(screen.getByText(/thấp hơn lương tối thiểu vùng/)).toBeInTheDocument()
  })

  it('keeps the caret in place when a digit is inserted in the middle', async () => {
    const user = userEvent.setup()
    renderWithProviders(<App />, { route: '/tinh-luong' })
    const gross = (await screen.findByLabelText('Lương gross mỗi tháng')) as HTMLInputElement
    await user.type(gross, '25000000')
    await user.type(gross, '9', { initialSelectionStart: 1, initialSelectionEnd: 1 })
    expect(gross.value).toBe('295.000.000')
    expect(gross.selectionStart).toBe(2)
  })
})
