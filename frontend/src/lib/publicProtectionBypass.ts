/**
 * Danh sách đường dẫn công khai KHÔNG kích hoạt `ContentProtectionBoundary` (không phủ vân nước,
 * không chặn sao chép/chuột phải và không bật Blur Shield khi đổi tab).
 *
 * Mục tiêu (Wave 0 — Xưởng Web SEO & Funnel):
 * - 15 nhóm trang công khai trước đăng nhập + trang chia sẻ kết quả/chứng nhận (`/report/*`,
 *   `/certificate/*`) + cửa Auth (`/v2/login`, `/v2/register`, `/v2/verify-email`, ...) phải mở
 *   hoàn toàn cho khách vãng lai (copy từ vựng/email, đổi tab sang Google Docs ở `/free-grade/`,
 *   tránh tăng bounce rate SEO).
 * - Các không gian học/thi và dữ liệu nội bộ (`/v2/student/*`, `/v2/teacher/*`, `/v2/org/*`,
 *   `/v2/admin/*`, `/v2/profile`, `/v2/payment`, `/v2/onboarding/mock-exam`, `/phieu/*`, ...)
 *   vẫn kích hoạt đầy đủ lớp bảo vệ.
 */

const PUBLIC_EXACT_PATHS = new Set<string>([
  '/',
  '/about',
  '/free-grade',
  '/mydeutschflow-la-gi',
  '/chi-phi',
  '/trung-tam',
  '/trung-tam/lo-trinh-chay-thu',
  '/tra-tu',
  '/schools',
  '/hoc-nghe',
  '/vocational-training',
  '/privacy',
  '/terms',
  '/support',
  '/v2/login',
  '/v2/register',
  '/v2/verify-email',
  '/v2/forgot-password',
  '/v2/reset-password',
  '/v2/activate',
  // Chỉ mở phễu giới thiệu `/v2/onboarding`; bài thi thử `/v2/onboarding/mock-exam` vẫn được bảo vệ.
  '/v2/onboarding',
])

const PUBLIC_PREFIX_PATHS = [
  '/phong-van',
  '/luyen-thi',
  '/cam-nang',
  '/report',
  '/certificate',
  '/teachers',
] as const

function normalizePath(raw: string): string {
  const withoutQuery = raw.split(/[?#]/, 1)[0] ?? ''
  if (!withoutQuery) return '/'
  let p = withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`
  if (p.length > 1 && p.endsWith('/')) {
    p = p.replace(/\/+$/, '')
  }
  // Bỏ tiền tố ngôn ngữ công khai `/en` hoặc `/de` (ví dụ `/en/schools`, `/de/phong-van/pflege`).
  if (p === '/en' || p === '/de') return '/'
  if (p.startsWith('/en/') || p.startsWith('/de/')) {
    p = p.slice(3)
  }
  return p || '/'
}

export function isPublicUnprotectedPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  const p = normalizePath(pathname)
  if (PUBLIC_EXACT_PATHS.has(p)) return true
  return PUBLIC_PREFIX_PATHS.some((prefix) => p === prefix || p.startsWith(`${prefix}/`))
}
