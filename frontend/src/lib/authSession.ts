// Web-only auth session storage.
//
// Storage strategy (web):
//   access token  → HttpOnly cookie `auth_access` set by backend (.mydeutschflow.com) + RAM-only closure mirror
//   refresh token → HttpOnly cookie `refresh_token` set by backend (never readable from JS)
//   expiry / role → non-sensitive cookies (`auth_exp`, `auth_logged_in`, `auth_role`, `auth_org_role`)

import { clearOnboardingDraft } from './onboardingDraft'
import { clearGuestSessionCache } from './guestSessionStore'
import {
  AUTH_EXP_COOKIE,
  AUTH_LOGGED_IN_COOKIE,
  COOKIE_SESSION_SENTINEL,
  hasLoggedInCookie,
  isBearerToken,
} from './authCookieMeta'

// ─── Storage keys ─────────────────────────────────────────────────────────────
const ACCESS_TOKEN_KEY   = 'accessToken'
const REFRESH_TOKEN_KEY  = 'refreshToken'
const LAST_TOKEN_REFRESH_KEY = 'lastTokenRefresh'

// ─── Cookie keys ──────────────────────────────────────────────────────────────
const AUTH_ACCESS_COOKIE    = 'auth_access'
const AUTH_ROLE_COOKIE      = 'auth_role'
// Org role (OWNER|ADMIN|TEACHER|STUDENT) is a SEPARATE claim from the global role. Mirrored to a
// cookie alongside auth_role so the client can read it without decoding the JWT. Empty for B2C users.
const AUTH_ORG_ROLE_COOKIE  = 'auth_org_role'

const TOKEN_REFRESH_INTERVAL_MS = 5 * 60 * 1000
const SESSION_MARKER_MAX_AGE_SECONDS = 30 * 24 * 60 * 60
const DEFAULT_ACCESS_TTL_MS = 15 * 60 * 1000

/** Access token chỉ giữ trong bộ nhớ closure của tab hiện tại — KHÔNG ghi xuống Web Storage hay document.cookie. */
let memoryAccessToken: string | null = null

/** Web build is never a native platform. Kept for backward-compat with existing callers. */
export function isNative(): boolean {
  return false
}

/** Always 'web' for this build. Kept for backward-compat with existing callers. */
export function getPlatform(): string {
  return 'web'
}

// ─── JWT helpers ──────────────────────────────────────────────────────────────

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const payload = token.split('.')[1]
    if (!payload) return null
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/')
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
    return JSON.parse(atob(padded)) as Record<string, unknown>
  } catch {
    return null
  }
}

function normalizeRole(role: string | null | undefined): string {
  return String(role ?? '').trim().toUpperCase()
}

function getRoleFromToken(accessToken: string): string {
  const payload = decodeJwtPayload(accessToken)
  const fromClaim = normalizeRole(typeof payload?.role === 'string' ? payload.role : '')
  return fromClaim || 'STUDENT'
}

function getOrgRoleFromToken(accessToken: string): string {
  const payload = decodeJwtPayload(accessToken)
  return normalizeRole(typeof payload?.orgRole === 'string' ? payload.orgRole : '')
}

// ─── Cookie helpers ────────────────────────────────────────────────────────────

function setCookie(name: string, value: string, maxAgeSeconds: number | null): void {
  if (typeof window === 'undefined') return
  const isSecure = window.location.protocol === 'https:'
  let cookieStr = `${name}=${encodeURIComponent(value)};path=/;SameSite=Lax`
  if (isSecure) cookieStr += ';Secure'
  if (maxAgeSeconds !== null) cookieStr += `;max-age=${maxAgeSeconds}`
  document.cookie = cookieStr
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`))
  return match ? decodeURIComponent(match[1]) : null
}

// ─── Cold-start readiness ───────────────────────────────────────────────────────
// Web reads tokens synchronously from sessionStorage, so there is nothing to warm.
// Kept (resolved) so callers that `await tokenCacheReady` on mount keep working.
export const tokenCacheReady: Promise<void> = Promise.resolve()

// ─── Public token API ─────────────────────────────────────────────────────────

// ─── Phiên hỗ trợ chỉ-đọc (admin xem như người dùng, V370) ─────────────────────
//
// Tab hỗ trợ là một tab RIÊNG mở bằng window.open(..., 'noopener') từ trang quản trị: sessionStorage
// của nó trống (không chép của tab admin). Token support (typ=support, ≤30 phút, KHÔNG có refresh)
// nằm ở sessionStorage của tab này + cookie `auth_support` (middleware định tuyến theo vai trò người
// dùng). Hai tab DÙNG CHUNG cookie — nên ở chế độ hỗ trợ, mọi đường dọn phiên KHÔNG được đụng các
// cookie auth_* của admin, và không bao giờ refresh (refresh sẽ biến tab hỗ trợ thành tab admin).

const SUPPORT_TOKEN_KEY = 'supportAccessToken'
const SUPPORT_SESSION_KEY = 'supportSession'
const AUTH_SUPPORT_COOKIE = 'auth_support'
/** Sự kiện window khi phiên hỗ trợ kết thúc/hết hạn (banner chuyển sang trạng thái "đã kết thúc"). */
export const SUPPORT_SESSION_ENDED_EVENT = 'df:support-session-ended'

export type SupportSessionInfo = {
  id: number
  /** ISO-8601 — mốc hết hạn của phiên (server). */
  expiresAt: string
  role: string
  orgRole: string
  targetName: string
  targetEmail: string
  /** true khi phiên đã kết thúc trên tab này (token đã bỏ). */
  ended?: boolean
}

function readSupportSession(): SupportSessionInfo | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = sessionStorage.getItem(SUPPORT_SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as SupportSessionInfo
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

/** Tab này đang (hoặc đã từng) là tab phiên hỗ trợ chỉ-đọc. */
export function isSupportMode(): boolean {
  return readSupportSession() !== null
}

/** Thông tin phiên hỗ trợ của tab này, hoặc null. */
export function getSupportSession(): SupportSessionInfo | null {
  return readSupportSession()
}

/**
 * Bắt đầu chế độ hỗ trợ trên tab hiện tại (trang /v2/support-session sau khi đổi mã). Bỏ access token
 * kế thừa (nếu có) KHÔNG qua clearTokens() — clearTokens xoá cookie phiên của admin.
 */
export function startSupportSession(token: string, info: SupportSessionInfo): void {
  if (typeof window === 'undefined') return
  memoryAccessToken = null
  sessionStorage.removeItem(ACCESS_TOKEN_KEY)
  sessionStorage.setItem(SUPPORT_TOKEN_KEY, token)
  sessionStorage.setItem(SUPPORT_SESSION_KEY, JSON.stringify({ ...info, ended: false }))
  const remaining = Math.max(0, Math.floor((Date.parse(info.expiresAt) - Date.now()) / 1000))
  setSupportCookie(token, remaining)
}

/**
 * Kết thúc chế độ hỗ trợ trên tab này (đã kết thúc ở server, hết hạn, hoặc 401): bỏ token support + cookie
 * `auth_support`, GIỮ thông tin phiên (đánh dấu ended) để tab hiện trạng thái "phiên đã kết thúc" thay vì rơi
 * về phiên của admin. Không đụng cookie auth_* của admin.
 */
export function markSupportSessionEnded(): void {
  if (typeof window === 'undefined') return
  const info = readSupportSession()
  if (!info) return
  sessionStorage.removeItem(SUPPORT_TOKEN_KEY)
  setSupportCookie('', 0)
  if (!info.ended) {
    sessionStorage.setItem(SUPPORT_SESSION_KEY, JSON.stringify({ ...info, ended: true }))
    window.dispatchEvent(new CustomEvent(SUPPORT_SESSION_ENDED_EVENT))
  }
}

function setSupportCookie(value: string, maxAgeSeconds: number): void {
  if (typeof window === 'undefined') return
  const isSecure = window.location.protocol === 'https:'
  let cookieStr = `${AUTH_SUPPORT_COOKIE}=${encodeURIComponent(value)};path=/;SameSite=Strict;max-age=${maxAgeSeconds}`
  if (isSecure) cookieStr += ';Secure'
  document.cookie = cookieStr
}

/**
 * Read the active access token (or cookie-session sentinel when authenticated via HttpOnly `auth_access`
 * in a newly opened/reloaded tab). Returns null if not signed in.
 */
export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null
  // Chế độ hỗ trợ: CHỈ token support (null sau khi phiên kết thúc) — không bao giờ rơi về token khác.
  if (isSupportMode()) return sessionStorage.getItem(SUPPORT_TOKEN_KEY)
  if (memoryAccessToken) return memoryAccessToken
  const legacyStored = sessionStorage.getItem(ACCESS_TOKEN_KEY) || localStorage.getItem(ACCESS_TOKEN_KEY)
  if (legacyStored) return legacyStored
  if (hasLoggedInCookie()) return COOKIE_SESSION_SENTINEL
  return null
}

/** Refresh token lives in an HttpOnly cookie on web — never readable from JS. */
export function getRefreshToken(): string | null {
  return null
}

/**
 * Vai trò đã XÁC ĐỊNH của phiên hiện tại, hoặc null khi CHƯA BIẾT — không có cookie auth_role và
 * không có access token (người dùng quay lại sau khi đóng trình duyệt: chỉ còn refresh cookie
 * HttpOnly, client chưa khôi phục token). Khác getAuthRole() ở chỗ KHÔNG mặc định 'STUDENT' — cổng
 * vai trò client (RoleAreaGuard) cần phân biệt "chưa biết" với "là học viên" để không đá nhầm một
 * admin đang chờ interceptor 401-refresh khôi phục token.
 */
export function getKnownAuthRole(): string | null {
  // Chế độ hỗ trợ: vai trò của NGƯỜI DÙNG đang được xem — cookie auth_role là của admin (dùng chung).
  const support = readSupportSession()
  if (support) return normalizeRole(support.role) || 'STUDENT'
  const fromCookie = normalizeRole(readCookie(AUTH_ROLE_COOKIE))
  if (fromCookie) return fromCookie
  const token = getAccessToken()
  if (token) return getRoleFromToken(token)
  return null
}

/** Current app role from cookie or JWT (defaults to STUDENT). */
export function getAuthRole(): string {
  return getKnownAuthRole() ?? 'STUDENT'
}

/**
 * Org role (OWNER|ADMIN|TEACHER|STUDENT) from cookie or JWT, or '' for B2C / non-org users.
 * Separate from getAuthRole(): an org owner is global TEACHER but OWNER inside the org.
 */
export function getOrgRole(): string {
  const support = readSupportSession()
  if (support) return normalizeRole(support.orgRole)
  const fromCookie = normalizeRole(readCookie(AUTH_ORG_ROLE_COOKIE))
  if (fromCookie) return fromCookie
  const token = getAccessToken()
  if (token) return getOrgRoleFromToken(token)
  return ''
}

export function isStudentRole(role?: string | null): boolean {
  return normalizeRole(role ?? getAuthRole()) === 'STUDENT'
}

export function shouldShowAiSpeakingQuota(): boolean {
  return isStudentRole()
}

type AuthLikeResponse = {
  accessToken?: string | null
  refreshToken?: string | null
  role?: string | null
  orgRole?: string | null
  orgId?: number | null
}

function getExpMsFromToken(accessToken: string): number {
  const payload = decodeJwtPayload(accessToken)
  const expSeconds = typeof payload?.exp === 'number' ? payload.exp : Number(payload?.exp)
  if (Number.isFinite(expSeconds) && expSeconds > 0) {
    return Math.floor(expSeconds * 1000)
  }
  return Date.now() + DEFAULT_ACCESS_TTL_MS
}

/**
 * Persist session state after login / token refresh.
 * - Access token is kept ONLY in closure memory (`memoryAccessToken`) and in the backend-issued
 *   `HttpOnly` `auth_access` cookie — NEVER written to `sessionStorage`, `localStorage`, or `document.cookie`.
 * - Non-sensitive markers (`auth_exp`, `auth_logged_in`, `auth_role`, `auth_org_role`) let newly opened tabs
 *   and proactive refresh work seamlessly with Zero 401.
 */
export function setTokens(response: AuthLikeResponse): void {
  if (isSupportMode()) {
    // Tab hỗ trợ không bao giờ nhận phiên thật (đăng nhập/refresh) — ghi đè sẽ trộn hai danh tính.
    throw new Error('Support session tab cannot store login tokens.')
  }
  const { accessToken, role, orgRole } = response
  if (!accessToken) {
    throw new Error('No access token in auth response. Login failed. Please try again.')
  }

  const resolvedRole = normalizeRole(role) || getRoleFromToken(accessToken)
  // Prefer the explicit AuthResponse field; fall back to the JWT claim. '' for B2C / non-org users.
  const resolvedOrgRole = normalizeRole(orgRole) || getOrgRoleFromToken(accessToken)
  const expMs = getExpMsFromToken(accessToken)

  memoryAccessToken = accessToken
  if (typeof window !== 'undefined') {
    sessionStorage.removeItem(ACCESS_TOKEN_KEY)
    localStorage.removeItem(ACCESS_TOKEN_KEY)
    localStorage.removeItem(REFRESH_TOKEN_KEY)
    sessionStorage.removeItem(REFRESH_TOKEN_KEY)
  }

  // Dọn cookie `auth_access` non-HttpOnly thế hệ cũ (nếu còn sót từ bản trước), tuyệt đối KHÔNG ghi JWT mới vào document.cookie.
  if (readCookie(AUTH_ACCESS_COOKIE) !== null) {
    setCookie(AUTH_ACCESS_COOKIE, '', 0)
  }
  setCookie(AUTH_EXP_COOKIE, String(expMs), SESSION_MARKER_MAX_AGE_SECONDS)
  setCookie(AUTH_ROLE_COOKIE, resolvedRole, SESSION_MARKER_MAX_AGE_SECONDS)
  setCookie(AUTH_ORG_ROLE_COOKIE, resolvedOrgRole, SESSION_MARKER_MAX_AGE_SECONDS)
  setCookie(AUTH_LOGGED_IN_COOKIE, '1', SESSION_MARKER_MAX_AGE_SECONDS)
}

/** Remove all tokens from storage. */
export function clearTokens(): void {
  if (typeof window === 'undefined') {
    memoryAccessToken = null
    return
  }

  if (isSupportMode()) {
    // Tab hỗ trợ: chỉ bỏ token support. TUYỆT ĐỐI không đụng cookie auth_* — đó là phiên của tab admin
    // (cookie dùng chung). Thông tin phiên giữ lại để tab hiện "phiên đã kết thúc".
    sessionStorage.removeItem(SUPPORT_TOKEN_KEY)
    return
  }

  memoryAccessToken = null
  sessionStorage.removeItem(ACCESS_TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
  sessionStorage.removeItem(REFRESH_TOKEN_KEY)
  localStorage.removeItem(ACCESS_TOKEN_KEY)

  const keysToRemove: string[] = []
  for (let i = 0; i < sessionStorage.length; i++) {
    const key = sessionStorage.key(i)
    if (key) keysToRemove.push(key)
  }
  keysToRemove.forEach(k => sessionStorage.removeItem(k))

  setCookie(AUTH_ACCESS_COOKIE, '', 0)
  setCookie(AUTH_EXP_COOKIE, '', 0)
  setCookie(AUTH_ROLE_COOKIE, '', 0)
  setCookie(AUTH_ORG_ROLE_COOKIE, '', 0)
  setCookie(AUTH_LOGGED_IN_COOKIE, '', 0)
}

/** Full logout: revoke server-side, clear local state, redirect to the v2 login. */
export async function logout(): Promise<void> {
  if (isSupportMode()) {
    await endSupportSessionFromTab()
    return
  }
  try {
    const token = getAccessToken()
    if (token) {
      const backendUrl = (process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8080')
        .replace(/\/+$/, '')
        .replace(/\/api$/, '')
      const headers: Record<string, string> = {}
      if (isBearerToken(token)) {
        headers.Authorization = `Bearer ${token}`
      }
      await fetch(`${backendUrl}/api/auth/logout`, {
        method: 'POST',
        headers,
        credentials: 'include',
        signal: AbortSignal.timeout(3000),
      })
    }
  } catch {
    // ignore network errors — still clear locally
  }
  clearTokens()
  // Draft onboarding KHÔNG gắn userId, mà effect resume ở /v2/onboarding chạy cho
  // bất kỳ tài khoản nào đã đăng nhập ghé qua. Bỏ lại draft khi đăng xuất là để
  // tài khoản thứ hai trên cùng máy bị GHI ĐÈ hồ sơ học bằng câu trả lời của
  // người trước (QA 2026-08-20, F-3) — không chỉ nhìn thấy, mà bị POST đè thật.
  //
  // Đặt ở logout() chứ KHÔNG ở clearTokens(): clearTokens() không phải tín hiệu
  // "phiên kết thúc" — cả /v2/login lẫn /login đều gọi nó ngay TRƯỚC POST
  // /auth/login chỉ để dọn token cũ. Móc dọn draft vào đó là buộc vòng đời của
  // draft vào một việc chẳng liên quan, và chặn sẵn đường "khách điền phễu →
  // đăng nhập tài khoản sẵn có → resume" nếu sau này link đăng nhập ở bước 5 của
  // /v2/onboarding có lưu draft (hiện nó chưa lưu).
  //
  // Còn hở: các đường thoát phiên không đi qua logout() — refresh token hết hạn,
  // middleware redirect, đóng trình duyệt — vẫn để lại draft. TTL 30 phút trong
  // onboardingDraft.ts là thứ chặn hậu quả ở những đường đó.
  clearOnboardingDraft()
  // Đợt 2 onboarding (17/09): con trỏ phiên khách cũng là trạng thái per-máy — người kế tiếp đăng
  // nhập không được claim phiên của người trước (server cũng chặn bằng 400, đây là lớp thứ hai).
  clearGuestSessionCache()
  // Full cutover: land on the v2 login (the legacy /login is being retired).
  window.location.href = '/v2/login'
}

/** Trang tab hỗ trợ rơi về khi không tự đóng được (trình duyệt chặn window.close). */
export const SUPPORT_SESSION_ENDED_ROUTE = '/v2/support-session?ended=1'

/**
 * "Đăng xuất" trong tab hỗ trợ = kết thúc phiên hỗ trợ: POST /api/support-session/end bằng token support (đường
 * ghi duy nhất được phép), bỏ token + cookie auth_support, rồi đóng tab. Không gọi /auth/logout (sẽ đăng xuất
 * admin), không đụng cookie phiên admin.
 */
export async function endSupportSessionFromTab(): Promise<void> {
  const token = typeof window === 'undefined' ? null : sessionStorage.getItem(SUPPORT_TOKEN_KEY)
  try {
    if (token) {
      const backendUrl = (process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8080')
        .replace(/\/+$/, '').replace(/\/api$/, '')
      await fetch(`${backendUrl}/api/support-session/end`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(3000),
      })
    }
  } catch {
    // mạng lỗi — phiên vẫn tự hết hạn ở server; dọn phía client như thường
  }
  markSupportSessionEnded()
  if (typeof window === 'undefined') return
  window.close()
  // window.close() bị chặn khi tab không do script mở (người dùng tự mở lại URL) → về trang "đã kết thúc".
  window.setTimeout(() => {
    if (!window.closed) window.location.assign(SUPPORT_SESSION_ENDED_ROUTE)
  }, 150)
}

// ─── Session keep-alive ───────────────────────────────────────────────────────

export function recordTokenRefresh(): void {
  if (typeof window !== 'undefined') {
    sessionStorage.setItem(LAST_TOKEN_REFRESH_KEY, String(Date.now()))
  }
}

export function shouldRefreshToken(): boolean {
  if (typeof window === 'undefined') return false
  const lastRefresh = sessionStorage.getItem(LAST_TOKEN_REFRESH_KEY)
  if (!lastRefresh) return false
  return Date.now() - parseInt(lastRefresh, 10) > TOKEN_REFRESH_INTERVAL_MS
}

// ─── Legacy aliases ───────────────────────────────────────────────────────────

/** @deprecated Use setTokens() instead */
export function syncAuthCookies(payload: { accessToken?: string | null; role?: string | null }): void {
  setTokens(payload)
}

/** @deprecated Use clearTokens() instead */
export function clearAuthCookies(): void {
  clearTokens()
}
