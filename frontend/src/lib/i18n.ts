/**
 * Interface language (PLAN-20261126-translate, D2/D5). Vietnamese is the source: every string in
 * the code stays Vietnamese and `t()` looks it up in the English dictionary below. Unknown keys
 * return the Vietnamese text, so a missing entry degrades to today's interface, never to a blank.
 * The choice is device-local (`localStorage['lang']`) and applied before the first paint.
 */
import { createContext, useContext } from 'react'

export type Lang = 'vi' | 'en'

const KEY = 'lang'

export function getLang(storage: Pick<Storage, 'getItem'> = localStorage): Lang {
  return storage.getItem(KEY) === 'en' ? 'en' : 'vi'
}

export function applyLang(lang: Lang) {
  document.documentElement.lang = lang
}

export function persistLang(lang: Lang, storage: Pick<Storage, 'setItem'> = localStorage) {
  storage.setItem(KEY, lang)
  applyLang(lang)
}

/** `{name}` placeholders in a dictionary entry or key are replaced from `vars`. */
export function fill(text: string, vars?: Record<string, string | number>) {
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  )
}

export function translate(lang: Lang, key: string, vars?: Record<string, string | number>) {
  const text = lang === 'en' ? (en[key] ?? key) : key
  return fill(text, vars)
}

export interface LangValue {
  lang: Lang
  setLang: (lang: Lang) => void
  t: (key: string, vars?: Record<string, string | number>) => string
}

export const LangContext = createContext<LangValue>({
  lang: 'vi',
  setLang: () => {},
  t: (key, vars) => translate('vi', key, vars),
})

export function useLang() {
  return useContext(LangContext)
}

/** Intl locale for dates and numbers. */
export function localeOf(lang: Lang) {
  return lang === 'en' ? 'en-GB' : 'vi-VN'
}

// Vietnamese source string → English. Keep keys byte-identical to the JSX text.
export const en: Record<string, string> = {
  // Layout
  'L2M Blog — trang chủ': 'L2M Blog — home',
  'Trang chủ': 'Home',
  'Đang theo dõi': 'Following',
  'Viết bài': 'Write',
  // Games page
  'Cờ caro và Tiến lên — chơi với máy hoặc cùng bạn bè.':
    'Caro and Tiến lên — play against the computer or with friends.',
  'Đang mở board game…': 'Opening the board game…',
  'Mở board game': 'Open the board game',
  'Tìm bài viết': 'Search posts',
  'Tìm bài viết…': 'Search posts…',
  'Viết, lưu giữ và chia sẻ': 'Write, keep and share',
  'Chuyển sang giao diện tối': 'Switch to the dark theme',
  'Chuyển sang giao diện sáng': 'Switch to the light theme',
  'Giao diện tối': 'Dark theme',
  'Giao diện sáng': 'Light theme',
  // Home
  'Nhật ký & chia sẻ': 'Journal & stories',
  'Viết lại những điều': 'Writing down what is',
  'đáng nhớ': 'worth remembering',
  'Những câu chuyện, ghi chép và trải nghiệm — được kể theo cách gần gũi nhất.':
    'Stories, notes and experiences, told the way friends tell them.',
  'Chưa có bài viết nào.': 'No posts yet.',
  'Trang này không có bài viết.': 'This page has no posts.',
  'Về trang 1': 'Back to page 1',
  'Bạn chưa theo dõi ai, hoặc những người bạn theo dõi chưa đăng bài. Mở trang một tác giả và bấm “+ Theo dõi”.':
    'You follow nobody yet, or the authors you follow have not published. Open an author page and press “+ Follow”.',
  'Kết quả cho “{q}”': 'Results for “{q}”',
  'Chuyên mục: {name}': 'Category: {name}',
  'Thẻ: #{slug}': 'Tag: #{slug}',
  'Bài viết của {name}': 'Posts by {name}',
  'Tác giả': 'Author',
  'Không tìm thấy tác giả': 'Author not found',
  'Không tìm thấy series': 'Series not found',
  'Series: {name}': 'Series: {name}',
  // Post page
  '← Tất cả bài viết': '← All posts',
  '{n} phút đọc': '{n} min read',
  '{n} lượt xem': '{n} views',
  '{n} lượt thích': '{n} likes',
  '✎ Sửa bài': '✎ Edit',
  'Xoá bài': 'Delete',
  'Xoá bài “{title}”? Không thể hoàn tác.': 'Delete “{title}”? This cannot be undone.',
  'Viết bởi': 'By',
  'Mục lục': 'Contents',
  'Bài viết liên quan': 'Related posts',
  'Báo cáo bài viết': 'Report this post',
  'Đăng nhập để thích bài viết': 'Sign in to like this post',
  'Đăng nhập để lưu bài viết': 'Sign in to save this post',
  '🔖 Lưu': '🔖 Save',
  Lưu: 'Save',
  'Đã lưu': 'Saved',
  'Thuộc series': 'Part of the series',
  '· Phần {i}/{n}': '· Part {i}/{n}',
  'Phần trước': 'Previous part',
  'Phần sau': 'Next part',
  'Bài này đã bị ẩn bởi quản trị viên từ {date}. Chỉ bạn và quản trị viên còn xem được.':
    'An administrator hid this post on {date}. Only you and administrators can still see it.',
  'Bản dịch máy từ tiếng Việt': 'Machine translation from Vietnamese',
  'Xem bản gốc': 'Show original',
  'Đang dịch…': 'Translating…',
  'Không dịch được trong trang này.': 'Translation is not available on this page.',
  'Mở bản dịch trên Google Dịch': 'Open on Google Translate',
  // Comments
  'Bình luận': 'Comments',
  'Chưa có bình luận nào. Hãy là người đầu tiên!': 'No comments yet. Be the first!',
  'Để lại bình luận': 'Leave a comment',
  'Trả lời {name}': 'Reply to {name}',
  'Trả lời': 'Reply',
  'Huỷ trả lời': 'Cancel reply',
  'Tên của bạn': 'Your name',
  'Nội dung bình luận': 'Your comment',
  'Gửi bình luận': 'Post comment',
  'Gửi trả lời': 'Post reply',
  'Cảm ơn bạn! Bình luận đã được đăng.': 'Thank you! Your comment is up.',
  '⚠ Hệ thống đã che từ ngữ không phù hợp trong bình luận này.':
    '⚠ Offensive words in this comment were masked.',
  // Share / follow / report / pagination / status / 404
  'Chia sẻ bài viết': 'Share this post',
  'Chia sẻ:': 'Share:',
  'Chia sẻ…': 'Share…',
  '🔗 Sao chép liên kết': '🔗 Copy link',
  'Sao chép liên kết:': 'Copy link:',
  '✓ Đã sao chép': '✓ Copied',
  '+ Theo dõi': '+ Follow',
  '✓ Đang theo dõi': '✓ Following',
  '{n} người theo dõi': '{n} followers',
  'Báo cáo': 'Report',
  'Lý do báo cáo (spam, xúc phạm, vi phạm bản quyền…)': 'Reason (spam, abuse, copyright…)',
  'Đã gửi báo cáo': 'Report sent',
  'Gửi báo cáo thất bại': 'Could not send the report',
  'Phân trang': 'Pagination',
  '← Trước': '← Previous',
  'Sau →': 'Next →',
  'Trang {page}/{total}': 'Page {page}/{total}',
  'Đang tải…': 'Loading…',
  'Không tải được nội dung. Kiểm tra kết nối rồi thử lại.':
    'Could not load this content. Check your connection and try again.',
  'Thử lại': 'Try again',
  'Không tìm thấy': 'Not found',
  'Trang bạn tìm không tồn tại.': 'The page you asked for does not exist.',
  'Về trang chủ': 'Back to home',
  // Account menu
  'Đăng nhập': 'Sign in',
  'Đăng xuất': 'Sign out',
  'Tài khoản': 'Account',
  'Tài khoản, {n} thông báo mới': 'Account, {n} new notifications',
  'Tổng quan': 'Overview',
  'Viết bài mới': 'New post',
  'Bài viết của tôi': 'My posts',
  'Bài đã lưu': 'Saved posts',
  'Thông báo': 'Notifications',
  'Hồ sơ của tôi': 'My profile',
  'Quản trị viên': 'Administrator',
  // Language toggle
  'Chuyển sang tiếng Anh': 'Switch to English',
  'Chuyển sang tiếng Việt': 'Switch to Vietnamese',
}
