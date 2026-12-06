// IMPORTANT: this file MUST live at `src/middleware.ts` (this project uses a `src/` dir).
// At the project root it is silently ignored by Next.js and never compiled — which is exactly
// why the middleware did nothing in production for a long time. Do not move it back to the root.
import { jwtVerify, decodeProtectedHeader, importSPKI, type JWTPayload } from 'jose'
import { NextRequest, NextResponse } from 'next/server'
import { mediaOrigins } from '../media-origins.mjs'
import { safeNext } from '@/lib/safeNext'
import { OWNER_CAPTURE_COOKIE, OWNER_CAPTURE_HEADER } from '@/lib/ownerCapture'
import { LOCALE_HEADER, isLocalizedPublicPath, isVietnameseOnlyPublicPath, localizedHref, publicHref, slugPageFor, splitLocalePrefix } from '@/lib/publicLocale'

type Role = 'STUDENT' | 'TEACHER' | 'MANAGER' | 'OWNER' | 'ADMIN'

// MANAGER/OWNER are first-class PLATFORM roles (2026-06-22): a centre manager/owner is its own global
// identity, NOT a TEACHER, and is strictly administrative (no teacher access). They route to /v2/org.
// The org-scoped `orgRole` claim (OWNER|MANAGER) is still emitted by JwtService and still gates /org/*
// — it works for both new tokens (role=OWNER/MANAGER) and any legacy token (role=TEACHER) until expiry,
// so the cutover needs no forced re-login.
type OrgRole = 'OWNER' | 'MANAGER'

// Verified token claims relevant to routing. orgRole is null for B2C / non-org users.
type VerifiedClaims = { role: Role; orgRole: OrgRole | null }

const AUTH_ACCESS_COOKIE = 'auth_access'
const AUTH_ROLE_COOKIE = 'auth_role'
// Tab phiên hỗ trợ chỉ-đọc (admin xem như người dùng, V370) — token typ=support do trang /v2/support-session đặt.
const AUTH_SUPPORT_COOKIE = 'auth_support'
// Persistent HttpOnly cookie set by the backend (com.deutschflow ... AuthController#REFRESH_TOKEN_COOKIE).
// Readable here because middleware runs server-side (HttpOnly only blocks document.cookie, not the
// request's Cookie header). Used to avoid bouncing a returning user whose access token has not been
// restored yet — see the !authenticatedRole branch below.
const AUTH_REFRESH_COOKIE = 'refresh_token'
// Cả bốn bề mặt đăng nhập: hai của v1 (đã được next.config redirect sang v2 — giữ ở đây làm lớp
// phòng thủ thứ hai) và hai của v2. Người đã đăng nhập gõ vào bất kỳ cái nào đều bị đá về nhà.
// Trước đây tập này chỉ có path v1, nên `/v2/login` KHÔNG có bounce: user đã đăng nhập vẫn thấy
// form và đăng nhập lại được — chính là đường dẫn tới "đăng nhập nhầm" mà đợt này phải bịt.
const LOGIN_ROUTES = new Set(['/login', '/register', '/v2/login', '/v2/register'])

/**
 * `trailingSlash: true` (next.config.mjs) means every real pathname ends in "/" — the URL the
 * middleware sees is `/login/`, never `/login`. Any EXACT string comparison below therefore has to
 * run on the de-slashed form, or it silently never matches (that is how the logged-in→home bounce
 * and the public `/org/accept` exemption both went dead). Prefix checks (startsWith) are unaffected.
 */
function routeKey(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/'
}

// Trang chủ theo vai trò trên Galerie v2 — đích DUY NHẤT của mọi lần đá người dùng trong file này.
// Bản đồ `roleHome()` legacy (/admin, /teacher, /student, /org) đã bị xoá: nó chính là thứ kéo người
// đã đăng nhập ngược về UI cũ. Sửa vai trò ở đây thì soát lại `homeFor()` trong `lib/roleRouting.ts`.
function v2RoleHome(role: Role): string {
  if (role === 'ADMIN') return '/v2/admin/users'
  if (role === 'OWNER' || role === 'MANAGER') return '/v2/org'
  if (role === 'TEACHER') return '/v2/teacher'
  return '/v2/student/dashboard'
}

/**
 * `pathname` là `prefix` hoặc nằm dưới nó — khớp theo NGUYÊN đoạn đường dẫn. `startsWith('/teacher')`
 * trần từng khớp cả `/teachers/…` (hồ sơ giáo viên công khai), nên học viên bị đá về Dashboard và
 * khách bị đá sang đăng nhập (09/11/2026).
 */
function isUnder(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

/** Trang chỉ dành cho một vai trò (prefix cứng). */
function requiredRole(pathname: string): Role | null {
  if (isUnder(pathname, '/admin')) return 'ADMIN'
  if (isUnder(pathname, '/teacher')) return 'TEACHER'
  if (isUnder(pathname, '/student')) return 'STUDENT'
  return null
}

/**
 * /org/* is gated by the SEPARATE orgRole claim (OWNER|MANAGER), not the global role — the centre
 * owner stays global TEACHER. Note: /org is NOT in requiredRole() on purpose; it has its own branch.
 *
 * EXCEPTION: /org/accept is the PUBLIC invite-acceptance page. Invited teachers reach it from an
 * email link with NO existing session (they may not even have an account yet) — the token in the
 * query string is the secret and the page guards itself. Gating it would bounce exactly the users
 * it targets to /login, so it must pass through ungated (mirrors how /onboarding stays guest-reachable).
 * The exemption compares on routeKey(): the live URL is `/org/accept/` and the un-slashed compare
 * never matched, so the invite link was gated → /login?next=… , dropping the ?token= secret with it.
 */
function requiresOrg(pathname: string): boolean {
  if (routeKey(pathname) === '/org/accept') return false
  return pathname.startsWith('/org')
}

/**
 * Funnel onboarding "value-first": KHÁCH (chưa có tài khoản) chạy hết funnel rồi mới đăng ký, nên
 * hai route này phải lọt qua cổng đăng nhập (xem nhánh `!authenticatedRole` bên dưới).
 * `/v2/onboarding` là bản port Galerie của `/onboarding` — thiếu nó ở đây thì user mới của v2
 * (đăng ký xong bị đẩy tới `/v2/onboarding`) và mọi khách vào thẳng đều bị đá về `/v2/login`.
 *
 * CHỈ hai path GỐC này được miễn. Hai nhánh con `/v2/onboarding/mock-exam` và
 * `/v2/onboarding/error-report` không nằm trong tập nào (giống hệt `/onboarding/mock-exam` ở v1):
 * chúng rơi vào nhánh "trang công khai" và tự gọi API có auth để tự gác mình.
 */
const GUEST_ONBOARDING_ROUTES = new Set(['/onboarding', '/v2/onboarding'])

/** Trang học viên nhưng giáo viên/admin vẫn được mở (demo + tránh JWT/cookie STUDENT stale khi DB đã TEACHER). */
function learnerSharedPaths(): Set<string> {
  return new Set(['/dashboard', '/speaking', '/roadmap', '/onboarding', '/v2/onboarding', '/news'])
}

function requiresLearnerShare(pathname: string): boolean {
  return learnerSharedPaths().has(routeKey(pathname))
}

/**
 * Bản /v2 của learnerSharedPaths. Mọi route dưới `/v2/student/*` mặc định bị cổng vai trò
 * STUDENT chặn (requiredRole('/student/…') === 'STUDENT'), nên một trang vốn DÙNG CHUNG ở v1 sẽ
 * mất quyền của GV/admin khi port sang đây.
 *
 * `/v2/student/news` là port của `/news` — vốn nằm trong learnerSharedPaths() ở trên (GV/admin
 * cũng đọc báo Đức). Thiếu ngoại lệ này thì sau khi xoá cây v1, GV/admin bấm vào tin tức sẽ bị đá
 * về trang chủ vai trò của họ.
 */
const V2_LEARNER_SHARED = new Set(['/v2/student/news'])

function allowedOnLearnerPath(role: Role): boolean {
  return role === 'STUDENT' || role === 'TEACHER' || role === 'ADMIN'
}

function normalizeRole(value: unknown): Role | null {
  const role = String(value ?? '').trim().toUpperCase()
  if (role === 'ADMIN' || role === 'OWNER' || role === 'MANAGER' || role === 'TEACHER' || role === 'STUDENT') {
    return role as Role
  }
  return null
}

// Only OWNER/MANAGER may enter /org/*. TEACHER/STUDENT memberships (or absent claim) → null = no access.
// 'ADMIN' is accepted as a legacy alias for MANAGER (pre-V225 tokens) so a token minted right before
// the rename still routes correctly until it expires; the backend no longer emits it.
function normalizeOrgRole(value: unknown): OrgRole | null {
  const orgRole = String(value ?? '').trim().toUpperCase()
  if (orgRole === 'OWNER') return 'OWNER'
  if (orgRole === 'MANAGER' || orgRole === 'ADMIN') return 'MANAGER'
  return null
}

// RS256 verification (S18): import the public key once. JWT_RSA_PUBLIC_KEY is a \n-escaped PEM.
let rsaPublicKeyPromise: ReturnType<typeof importSPKI> | null = null
function loadRsaPublicKey(): ReturnType<typeof importSPKI> | null {
  const pem = process.env.JWT_RSA_PUBLIC_KEY
  if (!pem) return null
  if (!rsaPublicKeyPromise) {
    rsaPublicKeyPromise = importSPKI(pem.replace(/\\n/g, '\n'), 'RS256')
  }
  return rsaPublicKeyPromise
}

// Phân loại token (09/11/2026, khớp JwtService.tokenType bên backend): chỉ access token mới qua cổng biên.
// Thiếu `typ` (hoặc rỗng) = access — token phát hành trước bản này vẫn chạy tới khi hết hạn. Mọi loại khác
// (`mfa` của bước 2FA, `guest`, `support`, loại lạ) nằm trong cookie auth_access đều coi như không hợp lệ.
function isAccessTokenType(typ: unknown): boolean {
  if (typ === undefined || typ === null) return true
  if (typeof typ !== 'string') return false
  const t = typ.trim()
  return t === '' || t === 'access'
}

function routingClaims(payload: JWTPayload): VerifiedClaims | null {
  if (!isAccessTokenType(payload.typ)) return null
  const role = normalizeRole(payload.role)
  return role ? { role, orgRole: normalizeOrgRole(payload.orgRole) } : null
}

async function verifyAccessToken(token: string): Promise<VerifiedClaims | null> {
  const payload = await verifyJwt(token)
  return payload ? routingClaims(payload) : null
}

/**
 * Cookie `auth_support` (tab phiên hỗ trợ chỉ-đọc, V370): token `typ=support` của NGƯỜI DÙNG đang được admin
 * xem. Chữ ký + hạn kiểm như access token; vai trò ADMIN không bao giờ hợp lệ ở đây (backend không phát).
 */
async function verifySupportToken(token: string): Promise<VerifiedClaims | null> {
  const payload = await verifyJwt(token)
  if (!payload || payload.typ !== 'support') return null
  const role = normalizeRole(payload.role)
  if (!role || role === 'ADMIN') return null
  return { role, orgRole: normalizeOrgRole(payload.orgRole) }
}

async function verifyOwnerCaptureToken(token: string): Promise<boolean> {
  const payload = await verifyJwt(token)
  return Boolean(payload && payload.typ === 'owner_capture' && normalizeRole(payload.role) === 'ADMIN')
}

async function verifyJwt(token: string): Promise<JWTPayload | null> {
  // Pick the verifier from the token's own algorithm header — supports HS256 (current) and RS256
  // (S18 migration) at the same time, so signing can flip without breaking verification.
  let alg: string | undefined
  try {
    alg = decodeProtectedHeader(token).alg
  } catch {
    return null
  }

  try {
    if (alg === 'RS256') {
      const keyPromise = loadRsaPublicKey()
      if (!keyPromise) {
        console.error('[DeutschFlow] CRITICAL: RS256 token received but JWT_RSA_PUBLIC_KEY is not set.')
        return null
      }
      const { payload } = await jwtVerify(token, await keyPromise)
      return payload
    }

    // HS256 (default / transition) — verify with the shared secret.
    const secret = process.env.JWT_SECRET
    if (!secret) {
      console.error(
        '[DeutschFlow] CRITICAL: JWT_SECRET is not set and the token is not RS256. ' +
        'Set JWT_SECRET (HS256, must match the backend) or migrate fully to RS256 via JWT_RSA_PUBLIC_KEY.'
      )
      return null
    }
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret))
    return payload
  } catch (err) {
    console.error('Middleware: Token verification failed:', err)
    return null
  }
}

// ─── Content Security Policy (per-request nonce) ────────────────────────────────
// This is the STRICT, nonce-based policy, kept Report-Only for now. Re-measured on prod
// 2026-09-07: middleware runs on EVERY page route (src/i18n/request.ts reads the locale
// cookie, so the whole tree renders dynamically — nothing is served prerendered) and Next
// stamps this nonce into every <script> tag it emits (verified 35/35 on `/`, 38/38 on
// /v2/login/). The old note here claiming middleware never runs on Amplify was STALE.
//
// The policy is set on the *request* header so Next.js nonces its inline scripts; the
// browser only receives the Report-Only variant. Violations POST to the backend collector
// (report-uri + Reporting-Endpoints below) — before 2026-09 there was no report directive,
// so violations went nowhere.
//
// Enforce flip (gated — do not do casually): CSP_ENFORCE=1 sends this policy as a real
// `Content-Security-Policy`. MEASURED locally (E4.0, `next start` 2026-09-07): setting the
// same header key here REPLACES the next.config floor value on these responses — the browser
// sees exactly ONE Content-Security-Policy header, this strict one (NOT two AND-intersecting
// headers as previously assumed). That is safe: directive-by-directive this policy is
// equal-or-tighter than the floor, and the floor still covers any response middleware does
// not touch (e.g. future prerendered pages). Every inline script already carries the nonce,
// so legitimate flows survive. Flip only after the collector shows the main flows clean for
// 72h, keeping the Report-Only header in parallel for comparison.
const backendOrigin = (process.env.NEXT_PUBLIC_BACKEND_URL || '').replace(/\/api\/?$/, '')
const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com'
// CSP violation collector (backend Spring endpoint). `report-uri` is the legacy CSP2
// delivery (CORS-exempt); `Reporting-Endpoints` + `report-to` is the modern Reporting API
// (its delivery preflights, which the backend's global /api/** CORS already answers).
// Empty backendOrigin (local dev without env) → both directives are simply omitted.
const cspReportCollector = backendOrigin ? `${backendOrigin}/api/public/csp-report` : ''
// E4 kill-switch: CSP_ENFORCE=1 (env server, đọc lúc khởi động instance compute) gửi chính sách
// strict ở dưới như Content-Security-Policy THẬT, song song với bản Report-Only (giữ ~1 tuần đầu
// sau khi bật để đối chiếu). MẶC ĐỊNH TẮT — merge code này không đổi hành vi prod. Bật/tắt = đặt/gỡ
// env trên Amplify + redeploy (~10 phút). Đo E4.0 (07/09, local): header set ở đây THAY THẾ giá trị
// floor cùng key của next.config trên các response qua middleware — browser thấy đúng MỘT header
// CSP là bản strict (chặt hơn/bằng floor ở mọi directive nên không mất lớp nào); floor vẫn phủ mọi
// response không qua middleware. CHỈ bật sau khi collector /api/public/csp-report cho thấy các
// flow chính sạch vi phạm 72h liên tục (gate Q2 — plan hạ tầng biên 07/09, cần owner gật).
const cspEnforceEnabled = process.env.CSP_ENFORCE === '1'

// Kho học liệu (PDF/audio/video/ảnh) — R2, presigned URL. Cùng nguồn với `images.remotePatterns`.
const MEDIA_HOSTS = mediaOrigins()

/**
 * Origin của iframe dashboard PostHog ở `/v2/admin/analytics`.
 *
 * ⚠️ Đây là `https://us.posthog.com` — **KHÁC** `https://us.i.posthog.com` của `api_host`
 * (script/connect). Ai siết `frame-src` mà copy host PostHog từ `connect-src` sang sẽ chặn trang
 * analytics của admin, và vì trang đó ít người mở, lỗi nằm im rất lâu (khảo sát E5 §2).
 */
function sharedDashboardOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_POSTHOG_SHARED_DASHBOARD_URL || ''
  if (!raw) return ''
  try {
    return new URL(raw).origin
  } catch {
    return ''
  }
}

// Cloudflare Turnstile (chống bot ở form đăng ký, 07/11/2026): widget là một iframe từ origin này. Chỉ
// thêm khi build có site key — không có key thì widget không render và CSP giữ nguyên như cũ.
const turnstileOrigin = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? 'https://challenges.cloudflare.com' : ''

// Google Analytics 4 trên trang công khai (15/11/2026, providers/GoogleAnalytics.tsx). Danh sách theo
// hướng dẫn CSP của Google cho GA4: script từ googletagmanager (strict-dynamic đã cho qua vì bundle mang
// nonce — nêu host làm fallback), gửi số liệu qua connect/img tới google-analytics + analytics.google.
const GA_SCRIPT_HOSTS = ['https://*.googletagmanager.com']
const GA_BEACON_HOSTS = ['https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://*.googletagmanager.com']

function buildCsp(nonce: string): string {
  // E5 đường 1 (owner chọn 08/09): bỏ `https:` khỏi img/connect/frame/media và bỏ hai host font
  // Google khỏi style/font. Lý do KHÔNG phải "cho chặt hơn" mà là **để đo được**: chừng nào còn
  // `https:` thì mọi host đều hợp lệ, nên collector không bao giờ báo host nào — soak E3 chạy 7 ngày
  // ra 0 vi phạm mà con số 0 đó không chứng minh được gì cho việc siết floor (đo 08/09, xem
  // plans/2026-09-07-soak-e3-lenh-doc-so-lieu.md). Vẫn là Report-Only nên KHÔNG chặn gì của người
  // dùng; cái giá là đồng hồ soak đặt lại từ ngày deploy bản này.
  const mediaHosts = MEDIA_HOSTS
  // Kho media nằm ở connect-src vì trình duyệt PUT thẳng tệp lên presigned URL (học liệu >25MB, bài nộp).
  const connectSrc = ["'self'", backendOrigin, posthogHost, ...MEDIA_HOSTS, ...GA_BEACON_HOSTS].filter(Boolean).join(' ')
  return [
    "default-src 'self'",
    // 'strict-dynamic' + nonce is honored by modern browsers; 'unsafe-inline' + https: are
    // ignored there and act only as fallbacks for older browsers.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' ${[posthogHost, turnstileOrigin, ...GA_SCRIPT_HOSTS].filter(Boolean).join(' ')} https: 'unsafe-inline'`,
    // Font là self-host thật: `next/font/google` tải file lúc BUILD rồi phục vụ từ `/_next/static`,
    // runtime không gọi fonts.googleapis.com/fonts.gstatic.com lần nào (khảo sát E5 §0).
    "style-src 'self' 'unsafe-inline'",
    `img-src ${["'self'", 'data:', 'blob:', ...mediaHosts, ...GA_BEACON_HOSTS].join(' ')}`,
    "font-src 'self' data:",
    `connect-src ${connectSrc}`,
    // The material reader embeds a presigned S3 object: the PDF (native, or converted from Word) in an
    // <iframe>, audio/video in their own elements. Without these two, both fall back to default-src
    // 'self' and every open reports a violation today — and would be blocked outright the day this
    // policy is flipped to enforced.
    `frame-src ${["'self'", sharedDashboardOrigin(), turnstileOrigin, ...mediaHosts].filter(Boolean).join(' ')}`,
    `media-src ${["'self'", 'blob:', 'data:', ...mediaHosts].join(' ')}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    // Workers: a strict-dynamic + nonce policy cannot nonce a Worker/SW script URL, so an
    // explicit worker-src is required the day this flips to enforced (an installed /sw.js
    // updates itself outside page CSP, but a `new Worker()` would fall back to script-src
    // where 'self' is ignored under strict-dynamic — and die).
    "worker-src 'self' blob:",
    // Nêu tường minh cho khớp floor: khi bật enforce, chính sách này THAY THẾ floor trên response
    // qua middleware, nên directive nào floor có mà đây thiếu là mất một lớp (ở đây `default-src
    // 'self'` phủ trùng, nhưng viết ra để lần đối chiếu sau không phải suy luận).
    "manifest-src 'self'",
    ...(cspReportCollector ? [`report-uri ${cspReportCollector}`, 'report-to csp'] : []),
  ].join('; ')
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Static assets and Next internals: no auth, no CSP needed.
  const isStaticAsset = /\.(?:ico|png|jpe?g|gif|svg|webp|avif|css|js|mjs|map|woff2?|ttf|eot|txt|xml|json|webmanifest)$/i.test(pathname)
  if (pathname.startsWith('/_next') || isStaticAsset) {
    return NextResponse.next()
  }

  const nonce = btoa(crypto.randomUUID())
  const csp = buildCsp(nonce)

  // Forward the nonce + enforced CSP on the *request* so Next.js nonces its inline scripts.
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set('Content-Security-Policy', csp)

  // Attach the Report-Only CSP to every response we return.
  const secure = <T extends NextResponse>(res: T): T => {
    if (cspEnforceEnabled) {
      res.headers.set('Content-Security-Policy', csp)
    }
    res.headers.set('Content-Security-Policy-Report-Only', csp)
    if (cspReportCollector) {
      // Names the "csp" endpoint group that the policy's `report-to csp` directive points at.
      res.headers.set('Reporting-Endpoints', `csp="${cspReportCollector}"`)
    }
    return res
  }
  const passThrough = () => secure(NextResponse.next({ request: { headers: requestHeaders } }))
  const redirectTo = (url: URL) => secure(NextResponse.redirect(url))

  // Ngôn ngữ theo URL cho trang công khai đã dịch (đợt 1 A+B+E, xem src/lib/publicLocale.ts).
  // Header ngôn ngữ & header quyền chụp/quay của chủ dự án chỉ do middleware gắn — xoá mọi bản khách tự gửi.
  requestHeaders.delete(LOCALE_HEADER)
  requestHeaders.delete(OWNER_CAPTURE_HEADER)

  // Xác minh chữ ký RS256/HS256 cho quyền chụp/quay duy nhất của Chủ dự án (ADMIN / SupportSession / df_owner_capture).
  if (Boolean(process.env.JWT_SECRET || process.env.JWT_RSA_PUBLIC_KEY)) {
    const ownerCookie = request.cookies.get(OWNER_CAPTURE_COOKIE)?.value
    const rawAccess = request.cookies.get(AUTH_ACCESS_COOKIE)?.value
    const rawSupport = request.cookies.get(AUTH_SUPPORT_COOKIE)?.value
    let isOwner = false
    if (ownerCookie && (await verifyOwnerCaptureToken(ownerCookie))) {
      isOwner = true
    } else if (rawAccess) {
      const c = await verifyAccessToken(rawAccess)
      if (c?.role === 'ADMIN') isOwner = true
    }
    if (!isOwner && rawSupport && (await verifySupportToken(rawSupport))) {
      isOwner = true
    }
    if (isOwner) {
      requestHeaders.set(OWNER_CAPTURE_HEADER, '1')
    }
  }
  const { locale: urlLocale, path: unprefixedPath } = splitLocalePrefix(pathname)
  // Trang mỗi ngôn ngữ một slug (đợt 3a): `/en/schools/` → render `/trung-tam/` bằng tiếng Anh.
  const slugPage = slugPageFor(urlLocale ?? 'vi', urlLocale ? unprefixedPath : pathname)
  if (urlLocale && slugPage) {
    requestHeaders.set(LOCALE_HEADER, urlLocale)
    const target = request.nextUrl.clone()
    target.pathname = `${slugPage}/`
    return secure(NextResponse.rewrite(target, { request: { headers: requestHeaders } }))
  }
  if (!urlLocale && slugPage) {
    // Như trang thường: cookie EN mà mở bản tiếng Việt → sang URL tiếng Anh. Cookie chọn một ngôn ngữ
    // trang CHƯA có (DE của trang trung tâm) → ở lại và ép tiếng Việt, để URL `/trung-tam/` luôn ra
    // đúng một ngôn ngữ (không render chữ Đức dưới canonical tiếng Việt).
    const cookieLocale = request.cookies.get('locale')?.value
    const cookieHref = cookieLocale === 'en' || cookieLocale === 'de' ? publicHref(cookieLocale, slugPage) : null
    if (cookieHref) {
      const target = new URL(cookieHref, request.url)
      target.search = request.nextUrl.search
      return redirectTo(target)
    }
    requestHeaders.set(LOCALE_HEADER, 'vi')
  }
  if (urlLocale && isLocalizedPublicPath(unprefixedPath)) {
    // `/en/` → render trang `/` bằng tiếng Anh; URL trên trình duyệt giữ nguyên `/en/`.
    requestHeaders.set(LOCALE_HEADER, urlLocale)
    const target = request.nextUrl.clone()
    target.pathname = unprefixedPath
    return secure(NextResponse.rewrite(target, { request: { headers: requestHeaders } }))
  }
  if (!urlLocale && isLocalizedPublicPath(pathname)) {
    // Khách đã chọn EN/DE (cookie) mà mở bản tiếng Việt không tiền tố → đưa sang URL đúng ngôn ngữ,
    // để một URL luôn ứng với đúng một ngôn ngữ (canonical/hreflang không mâu thuẫn). Bot không có
    // cookie nên luôn nhận bản tiếng Việt ở `/`. Không đoán theo Accept-Language: dễ làm rối bot.
    const cookieLocale = request.cookies.get('locale')?.value
    if (cookieLocale === 'en' || cookieLocale === 'de') {
      // Dựng URL thẳng thay vì nextUrl.clone(): NextURL tự bỏ dấu "/" cuối theo cấu hình, tốn thêm
      // một chặng redirect `/en` → `/en/`.
      const target = new URL(localizedHref(cookieLocale, pathname), request.url)
      target.search = request.nextUrl.search
      return redirectTo(target)
    }
  }
  if (!urlLocale && isVietnameseOnlyPublicPath(pathname)) {
    // Trang công khai chỉ có tiếng Việt (đợt 1, 14/11/2026): ép `vi` để `<html lang>` và chữ chung
    // (header, footer) không chạy theo cookie EN/DE trên nội dung tiếng Việt.
    requestHeaders.set(LOCALE_HEADER, 'vi')
  }

  // ĐÃ GỠ: kill-switch `GALERIE_V2_DISABLED` (bounce mọi /v2/* về path legacy tương ứng).
  //
  // Vì sao phải gỡ NGAY trong đợt này, không đợi tới lúc xoá cây v1: từ nay `next.config.mjs`
  // redirect /login → /v2/login. Nếu kill-switch còn sống và ai đó bật nó, /v2/login sẽ bị đá về
  // /login, rồi next.config lại đá ngược lên /v2/login → VÒNG LẶP REDIRECT VÔ HẠN, chết cả site.
  // Bản thân kill-switch cũng đã mất tác dụng từ lúc cutover: V2Gate là passthrough và chính trang
  // /login legacy cũng đẩy người dùng sang bề mặt v2 sau khi đăng nhập.
  //
  // Rollback thay thế: revert commit / redeploy bản trước trên Amplify (env GALERIE_V2_DISABLED
  // không còn được đọc ở bất kỳ đâu — xoá nó khỏi Amplify để khỏi ai bật nhầm theo runbook cũ).

  // UI 2.0 (Galerie v2) EDGE auth gate. The /v2 role areas have their OWN login (/v2/login) and role
  // homes, so the legacy gating below — which only matches unprefixed paths — never covers them and
  // leaves /v2/admin/* etc. reachable (shell visible) by anonymous users. Gate them here, keeping the
  // user inside /v2. Strip the "/v2" prefix to reuse the same role/org resolution. Degrade gracefully
  // when no JWT verifier is configured (same posture as the legacy gate below — see the #67 note).
  const hasVerifierForV2 = Boolean(process.env.JWT_SECRET || process.env.JWT_RSA_PUBLIC_KEY)
  if (pathname.startsWith('/v2/')) {
    const v2Path = pathname.slice(3) || '/'
    const v2Required = requiredRole(v2Path)
    const v2Org = requiresOrg(v2Path)
    if (v2Required || v2Org) {
      const v2Access = request.cookies.get(AUTH_ACCESS_COOKIE)?.value
      const hasV2LoggedInMarker =
        request.cookies.get('auth_logged_in')?.value === '1' &&
        (!isUnder(v2Path, '/admin') || request.cookies.get('auth_role')?.value === 'ADMIN')
      const hasV2Refresh = Boolean(request.cookies.get(AUTH_REFRESH_COOKIE)?.value) || hasV2LoggedInMarker

      // FAIL-SAFE anonymous bounce — runs BEFORE (and independently of) any token verification, so it
      // holds even when the edge verifier env (JWT_RSA_PUBLIC_KEY / JWT_SECRET) is ABSENT on Amplify.
      // That absence is exactly why prod leaked the role-area shell to logged-out visitors: the whole
      // gate used to be wrapped in `&& hasVerifierForV2`, so with no verifier it never ran and the
      // request fell through to a blank/erroring shell (QA 2026-07-16). A request that carries NEITHER
      // the access mirror cookie NOR the persistent refresh cookie is an anonymous visitor — send it to
      // /v2/login. A signed-in user ALWAYS carries at least one of those cookies, so this never bounces
      // them; deciding it needs no signature check because cookie *presence*, not validity, is enough.
      if (!v2Access && !hasV2Refresh) {
        const loginUrl = new URL('/v2/login', request.url)
        loginUrl.searchParams.set('next', pathname)
        return redirectTo(loginUrl)
      }

      // Role/org-aware routing (below) DOES need a verified token. Without a verifier we cannot do that
      // here, so degrade gracefully — pass the request through and let backend authz enforce (same
      // posture as the legacy gate further down; see the #67 note). The anonymous bounce above already
      // protected the only case that can be decided without a signature.
      if (!hasVerifierForV2) {
        return passThrough()
      }

      let v2Claims = v2Access ? await verifyAccessToken(v2Access) : null
      // Phiên hỗ trợ chỉ-đọc: tab hỗ trợ và tab admin DÙNG CHUNG cookie, nên tab hỗ trợ vẫn mang auth_access của
      // admin. Ngoài /v2/admin/**, khi auth_access là ADMIN và có auth_support hợp lệ → định tuyến theo vai trò
      // NGƯỜI DÙNG đang được xem. /v2/admin/** luôn theo auth_access (token support không bao giờ mở khu quản
      // trị). Trình duyệt của người dùng thường (auth_access không phải ADMIN) không bị ảnh hưởng.
      const supportCookie = request.cookies.get(AUTH_SUPPORT_COOKIE)?.value
      if (supportCookie && v2Claims?.role === 'ADMIN' && !isUnder(v2Path, '/admin')) {
        const supportClaims = await verifySupportToken(supportCookie)
        if (supportClaims) v2Claims = supportClaims
      }
      const v2Role = v2Claims?.role ?? null
      if (!v2Role) {
        // Access cookie missing/invalid but a refresh cookie IS present: a returning user whose access
        // token has not been restored yet — let the client restore it rather than forcing a re-login.
        // (Anonymous users, who have no refresh cookie either, were already bounced above.)
        if (hasV2Refresh) {
          return passThrough()
        }
        const loginUrl = new URL('/v2/login', request.url)
        loginUrl.searchParams.set('next', pathname)
        return redirectTo(loginUrl)
      }
      if (v2Org) {
        // Platform OWNER/MANAGER always have org access (new roles, V235+).
        // Legacy: TEACHER with org-level OWNER/MANAGER orgRole claim still works until token expiry.
        // ADMIN platform role is intentionally excluded even if they carry an orgRole claim.
        const canAccessOrg =
          v2Role === 'OWNER' ||
          v2Role === 'MANAGER' ||
          (v2Role === 'TEACHER' && (v2Claims?.orgRole === 'OWNER' || v2Claims?.orgRole === 'MANAGER'))
        if (canAccessOrg) {
          return passThrough()
        }
        return redirectTo(new URL(v2RoleHome(v2Role), request.url))
      }
      // Trang /v2 dùng chung cho người học (xem V2_LEARNER_SHARED): STUDENT/TEACHER/ADMIN đều vào
      // được, đúng như bản v1 tương ứng. Phải xét TRƯỚC cổng vai trò cứng bên dưới.
      if (V2_LEARNER_SHARED.has(routeKey(pathname))) {
        if (!allowedOnLearnerPath(v2Role)) {
          return redirectTo(new URL(v2RoleHome(v2Role), request.url))
        }
        return passThrough()
      }
      if (v2Required !== v2Role) {
        return redirectTo(new URL(v2RoleHome(v2Role), request.url))
      }
      return passThrough()
    }
  }

  const required = requiredRole(pathname)
  const learnerShare = requiresLearnerShare(pathname)
  const orgGated = requiresOrg(pathname)
  const accessCookie = request.cookies.get(AUTH_ACCESS_COOKIE)?.value

  // No JWT verifier configured (neither HS256 secret nor RS256 public key) → the middleware
  // physically cannot verify tokens. DEGRADE GRACEFULLY to the app's prior posture (client-side
  // route guards + backend authorization), which ran safely for months before this middleware
  // executed at all. The backend independently verifies every JWT on every request, so passing
  // through here is NOT a security regression — it only disables the edge UX/role-routing layer.
  // A hard 503 here instead white-screens the ENTIRE authenticated app the moment a verifier env
  // var is missing or mid-rotation (this is exactly the #67 outage). The loud, fail-fast signal
  // belongs at DEPLOY time in amplify.yml's build guard; this branch is the runtime safety net so
  // a single missing env var can never take prod down again.
  const hasVerifier = Boolean(process.env.JWT_SECRET || process.env.JWT_RSA_PUBLIC_KEY)
  if (!hasVerifier) {
    if (required || learnerShare || orgGated) {
      console.error(
        '[DeutschFlow] CRITICAL: no JWT verifier configured. Set JWT_RSA_PUBLIC_KEY (RS256, ' +
        'production) or JWT_SECRET (HS256, must match backend). Edge auth gating is DISABLED; ' +
        'relying on client guards + backend authz until a verifier is configured.'
      )
    }
    return passThrough()
  }

  // Routes that need no gating (public pages): attach CSP and pass through without a JWT verify.
  if (!required && !learnerShare && !orgGated && !LOGIN_ROUTES.has(routeKey(pathname))) {
    return passThrough()
  }

  const claims = accessCookie ? await verifyAccessToken(accessCookie) : null
  const authenticatedRole = claims?.role ?? null

  // Đã đăng nhập mà vào bề mặt login (v1 lẫn v2) → về nhà, KHÔNG cho thấy form nữa. Tôn trọng
  // `?next=` (middleware tự đặt khi đá người chưa đăng nhập ra) để deep-link không bị mất.
  if (LOGIN_ROUTES.has(routeKey(pathname)) && authenticatedRole) {
    const next = safeNext(request.nextUrl.searchParams.get('next'))
    return redirectTo(new URL(next ?? v2RoleHome(authenticatedRole), request.url))
  }

  if (!required && !learnerShare && !orgGated) {
    return passThrough()
  }

  if (!authenticatedRole) {
    // No valid access token on this request. The access mirror cookie (auth_access) is SESSION-scoped
    // (cleared on browser close), but refresh_token is a persistent HttpOnly cookie. A returning user
    // (browser reopened) therefore has the refresh cookie but no fresh access token yet — the client
    // restores it via the 401-refresh interceptor AFTER the page loads. Hard-redirecting here would
    // force a needless re-login. So only redirect when there is NO session at all (no refresh cookie);
    // otherwise let the request through so the client can restore the token. Role gating below still
    // applies once a valid access token is present; until then client guards + backend authz enforce.
    const hasLegacyLoggedInMarker =
      request.cookies.get('auth_logged_in')?.value === '1' &&
      (!isUnder(pathname, '/admin') || request.cookies.get('auth_role')?.value === 'ADMIN')
    const hasRefreshSession = Boolean(request.cookies.get(AUTH_REFRESH_COOKIE)?.value) || hasLegacyLoggedInMarker
    if (hasRefreshSession) {
      return passThrough()
    }
    // Value-first onboarding: /onboarding (v1) và /v2/onboarding (Galerie) đều mở cho khách chưa có
    // tài khoản. Trang tự chạy funnel guest rồi tự chặn ở bước đăng ký; mọi learner path còn lại
    // vẫn bị đá về login.
    if (GUEST_ONBOARDING_ROUTES.has(routeKey(pathname))) {
      return passThrough()
    }
    // Bề mặt đăng nhập DUY NHẤT từ nay là /v2/login (trang /login legacy đã bị next.config đá sang
    // đây; đá thẳng tới đích để khỏi tốn một chặng redirect).
    const loginUrl = new URL('/v2/login', request.url)
    loginUrl.searchParams.set('next', pathname)
    return redirectTo(loginUrl)
  }

  if (learnerShare) {
    if (!allowedOnLearnerPath(authenticatedRole)) {
      return redirectTo(new URL(v2RoleHome(authenticatedRole), request.url))
    }
    return passThrough()
  }

  if (orgGated) {
    // /org/* is gated by the SEPARATE orgRole claim, NOT the global role: the centre owner is global
    // TEACHER and must keep /teacher access. A logged-in user without OWNER/ADMIN orgRole is bounced
    // back to their normal home rather than to login — they ARE authenticated, just not an org admin.
    // Owners reach /org via an in-app link, so we never auto-redirect INTO /org.
    if (claims?.orgRole === 'OWNER' || claims?.orgRole === 'MANAGER') {
      return passThrough()
    }
    return redirectTo(new URL(v2RoleHome(authenticatedRole), request.url))
  }

  if (required !== authenticatedRole) {
    // Sai vai trò trên một trang legacy → về NHÀ Ở V2, không phải trang chủ legacy tương ứng.
    // Đây là mấu chốt của đợt này: mọi ngả đường trong middleware giờ đều đổ về bề mặt v2.
    return redirectTo(new URL(v2RoleHome(authenticatedRole), request.url))
  }

  return passThrough()
}

export const config = {
  // Run on every page so CSP applies site-wide. Exclude Next internals, API routes, and the favicon.
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
}
