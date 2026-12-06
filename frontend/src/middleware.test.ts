// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest'
import { SignJWT } from 'jose'
import { NextRequest } from 'next/server'
import { middleware } from './middleware'

// Build a request at the given (trailing-slash) path with an optional cookie set. NextRequest parses
// the `cookie` header into request.cookies, which is what the middleware reads.
function req(path: string, cookies: Record<string, string> = {}): NextRequest {
  const cookieHeader = Object.entries(cookies)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('; ')
  return new NextRequest(`https://app.test${path}`, {
    headers: cookieHeader ? { cookie: cookieHeader } : {},
  })
}

function isPassThrough(res: Response): boolean {
  // NextResponse.next() carries this header and no Location; a redirect carries a Location.
  return res.headers.get('location') === null
}

const ENV_KEYS = ['JWT_SECRET', 'JWT_RSA_PUBLIC_KEY'] as const

function setVerifier(present: boolean): void {
  for (const k of ENV_KEYS) delete process.env[k]
  if (present) process.env.JWT_SECRET = 'test-hs256-secret'
}

describe('middleware — /v2 role-area anonymous bounce', () => {
  const snapshot = { ...process.env }
  afterEach(() => {
    for (const k of ENV_KEYS) delete process.env[k]
    if (snapshot.JWT_SECRET) process.env.JWT_SECRET = snapshot.JWT_SECRET
    if (snapshot.JWT_RSA_PUBLIC_KEY) process.env.JWT_RSA_PUBLIC_KEY = snapshot.JWT_RSA_PUBLIC_KEY
  })

  // The core prod regression: with NO verifier configured on Amplify, the whole edge gate used to
  // degrade to passthrough and leak the role-area shell to logged-out visitors. The bounce must fire
  // on cookie-presence alone, without a verifier.
  it('redirects anonymous (no cookies) on /v2/admin/users to /v2/login WITHOUT a verifier', async () => {
    setVerifier(false)
    const res = await middleware(req('/v2/admin/users/'))
    expect(res.status).toBe(307)
    const loc = res.headers.get('location') ?? ''
    expect(loc).toContain('/v2/login')
    expect(loc).toContain('next=%2Fv2%2Fadmin%2Fusers%2F')
  })

  it('redirects anonymous on /v2/student/dashboard to /v2/login WITHOUT a verifier', async () => {
    setVerifier(false)
    const res = await middleware(req('/v2/student/dashboard/'))
    expect(res.status).toBe(307)
    expect(res.headers.get('location') ?? '').toContain('/v2/login')
  })

  it('redirects anonymous on /v2/teacher and /v2/org too', async () => {
    setVerifier(false)
    for (const p of ['/v2/teacher/', '/v2/org/']) {
      const res = await middleware(req(p))
      expect(res.status, `path ${p}`).toBe(307)
      expect(res.headers.get('location') ?? '', `path ${p}`).toContain('/v2/login')
    }
  })

  it('still redirects anonymous WHEN a verifier IS present (same outcome, earlier branch)', async () => {
    setVerifier(true)
    const res = await middleware(req('/v2/admin/users/'))
    expect(res.status).toBe(307)
    expect(res.headers.get('location') ?? '').toContain('/v2/login')
  })

  // A returning user carries the persistent HttpOnly refresh cookie but may have lost the session-scoped
  // access mirror. They must NOT be bounced — the client restores the access token after load.
  it('passes a returning user (refresh cookie only) through without a verifier', async () => {
    setVerifier(false)
    const res = await middleware(req('/v2/admin/users/', { refresh_token: 'r' }))
    expect(isPassThrough(res)).toBe(true)
  })

  it('passes a user with an access mirror cookie through without a verifier (graceful degrade)', async () => {
    setVerifier(false)
    const res = await middleware(req('/v2/student/dashboard/', { auth_access: 'a' }))
    expect(isPassThrough(res)).toBe(true)
  })

  // Guardrails: the bounce must never touch the login/register/guest/invite surfaces, or it would
  // create a redirect loop (login → login) or lock invited teachers out of the public accept page.
  it('does NOT bounce /v2/login (no loop) even anonymous + no verifier', async () => {
    setVerifier(false)
    const res = await middleware(req('/v2/login/'))
    expect(isPassThrough(res)).toBe(true)
  })

  it('does NOT bounce the guest /v2/onboarding funnel', async () => {
    setVerifier(false)
    const res = await middleware(req('/v2/onboarding/'))
    expect(isPassThrough(res)).toBe(true)
  })

  it('does NOT bounce the public /v2/org/accept invite page', async () => {
    setVerifier(false)
    const res = await middleware(req('/v2/org/accept/'))
    expect(isPassThrough(res)).toBe(true)
  })
})

describe('middleware — người đã đăng nhập vào trang đăng nhập với ?next=', () => {
  const snapshot = { ...process.env }
  afterEach(() => {
    for (const k of ENV_KEYS) delete process.env[k]
    if (snapshot.JWT_SECRET) process.env.JWT_SECRET = snapshot.JWT_SECRET
    if (snapshot.JWT_RSA_PUBLIC_KEY) process.env.JWT_RSA_PUBLIC_KEY = snapshot.JWT_RSA_PUBLIC_KEY
  })

  async function studentCookie(): Promise<Record<string, string>> {
    setVerifier(true)
    const token = await new SignJWT({ role: 'STUDENT' })
      .setProtectedHeader({ alg: 'HS256' })
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode('test-hs256-secret'))
    return { auth_access: token }
  }

  it('next nội bộ hợp lệ → chuyển tới đúng đường dẫn đó', async () => {
    const res = await middleware(req('/v2/login/?next=%2Fv2%2Fstudent%2Fexam%2F%3Ftab%3D1', await studentCookie()))
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toBe('https://app.test/v2/student/exam/?tab=1')
  })

  it('next không hợp lệ → về trang chủ theo vai trò, luôn cùng origin', async () => {
    const cookies = await studentCookie()
    for (const bad of ['%2F%2Fexample.com', '%2F%5Cexample.com', '%2F%255Cexample.com', '%2F%09%2Fexample.com', 'https%3A%2F%2Fexample.com']) {
      const res = await middleware(req(`/v2/login/?next=${bad}`, cookies))
      expect(res.status, bad).toBe(307)
      expect(res.headers.get('location'), bad).toBe('https://app.test/v2/student/dashboard')
    }
  })
})

describe('middleware — chống giả mạo header x-df-owner-capture & phiên quay lại sau 15 phút', () => {
  const snapshot = { ...process.env }
  afterEach(() => {
    for (const k of ENV_KEYS) delete process.env[k]
    if (snapshot.JWT_SECRET) process.env.JWT_SECRET = snapshot.JWT_SECRET
    if (snapshot.JWT_RSA_PUBLIC_KEY) process.env.JWT_RSA_PUBLIC_KEY = snapshot.JWT_RSA_PUBLIC_KEY
  })

  it('gỡ sạch header x-df-owner-capture do client cố tình giả mạo và chỉ bật khi df_owner_capture có chữ ký hợp lệ', async () => {
    setVerifier(true)
    const spoofed = new NextRequest('https://app.test/', {
      headers: { 'x-df-owner-capture': '1' },
    })
    const resAnon = await middleware(spoofed)
    expect(resAnon.headers.get('x-middleware-request-x-df-owner-capture')).toBeNull()

    const ownerToken = await new SignJWT({ typ: 'owner_capture', role: 'ADMIN' })
      .setProtectedHeader({ alg: 'HS256' })
      .setExpirationTime('30d')
      .sign(new TextEncoder().encode('test-hs256-secret'))
    const resOwner = await middleware(req('/', { df_owner_capture: ownerToken }))
    expect(resOwner.headers.get('x-middleware-request-x-df-owner-capture')).toBe('1')
  })

  it('học viên hết hạn auth_access sau 15 phút nhưng còn auth_logged_in=1 được cho qua /v2/student/dashboard để client refresh, nhưng vẫn bị chặn ở /v2/admin', async () => {
    setVerifier(true)
    const resStudent = await middleware(
      req('/v2/student/dashboard/', { auth_logged_in: '1', auth_role: 'STUDENT' }),
    )
    expect(isPassThrough(resStudent)).toBe(true)

    const resAdminAttempt = await middleware(
      req('/v2/admin/users/', { auth_logged_in: '1', auth_role: 'STUDENT' }),
    )
    expect(resAdminAttempt.status).toBe(307)
    expect(resAdminAttempt.headers.get('location') ?? '').toContain('/v2/login')
  })
})
