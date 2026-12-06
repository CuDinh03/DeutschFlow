/**
 * Metadata cookie không nhạy cảm của phiên đăng nhập Web (hỗ trợ HttpOnly `auth_access` + Zero-401 proactive refresh).
 *
 * - Token thật `auth_access` và `refresh_token` nằm trong cookie `HttpOnly` do Backend phát hành (`.mydeutschflow.com`).
 * - JavaScript KHÔNG BAO GIỜ ghi `auth_access` vào `document.cookie`, `localStorage`, hay `sessionStorage`.
 * - Để các màn hình mở tab mới / F5 sau 15 phút làm mới token TRƯỚC khi bắn 7 request song song (Zero 401),
 *   client đọc hai dấu hiệu không nhạy cảm: `auth_logged_in=1` và `auth_exp=<epoch_ms>`.
 */

export const COOKIE_SESSION_SENTINEL = '__cookie_session__'
export const AUTH_LOGGED_IN_COOKIE = 'auth_logged_in'
export const AUTH_EXP_COOKIE = 'auth_exp'

/** Đệm làm mới sớm 20 giây trước mốc hết hạn để tránh 401 sát biên mạng. */
const PROACTIVE_REFRESH_SKEW_MS = 20_000

export function readBrowserCookie(name: string): string | null {
  if (typeof document === 'undefined') return null
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`))
  return match ? decodeURIComponent(match[1]) : null
}

/** Token là chuỗi Bearer thật sự (không phải sentinel phiên cookie HttpOnly). */
export function isBearerToken(token: string | null | undefined): token is string {
  return Boolean(token && token !== COOKIE_SESSION_SENTINEL)
}

/** Có phiên đăng nhập cookie đang mở trên trình duyệt (`auth_logged_in=1`). */
export function hasLoggedInCookie(): boolean {
  return readBrowserCookie(AUTH_LOGGED_IN_COOKIE) === '1'
}

/** Đọc mốc hết hạn access token (epoch ms) từ cookie `auth_exp` (hoặc null nếu không có/không hợp lệ). */
export function readAuthExpMs(): number | null {
  const raw = readBrowserCookie(AUTH_EXP_COOKIE)
  if (!raw) return null
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : null
}

/**
 * Trả `true` khi trình duyệt đang có phiên đăng nhập (`auth_logged_in=1`) nhưng access token đã hết hạn
 * hoặc sắp hết hạn trong 20 giây tới theo `auth_exp` — cần gọi `refreshAccessToken()` single-flight TRƯỚC
 * khi phát các request song song để đạt Zero 401.
 *
 * Khi `auth_exp` vắng mặt (ví dụ trong unit test mock không dựng cookie `auth_exp`), trả `false`
 * để không can thiệp vào các ca test giả lập 401 truyền thống.
 */
export function isCookieAccessTokenExpiring(nowMs = Date.now()): boolean {
  if (!hasLoggedInCookie()) return false
  const expMs = readAuthExpMs()
  if (expMs === null) return false
  return nowMs + PROACTIVE_REFRESH_SKEW_MS >= expMs
}

/** Các đường dẫn auth/public KHÔNG được chặn chờ proactive refresh (tránh khoá login/refresh/logout). */
export function shouldSkipProactiveRefreshForUrl(url: string | undefined): boolean {
  if (!url) return false
  if (/\/public(\/|$|\?)/.test(url)) return true
  if (/\/auth\//.test(url) && !/\/auth\/me(\/|$|\?)/.test(url)) return true
  return false
}
