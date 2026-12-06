'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { TriangleAlert, X } from 'lucide-react'
import api, { problemCode } from '@/lib/api'
import { setTokens, clearTokens, recordTokenRefresh } from '@/lib/authSession'
import { isMfaChallenge, MFA_ERROR, type AuthSession, type MfaChallenge } from '@/lib/mfaApi'
import { isDeviceOtpChallenge, type DeviceOtpChallenge } from '@/lib/deviceOtpApi'
import { landingAfterLogin } from '@/lib/roleRouting'
import { safeNext } from '@/lib/safeNext'
import { useUserStore } from '@/stores/useUserStore'
import { useTracking } from '@/hooks/useTracking'
import { registerPushNotifications } from '@/hooks/usePushNotifications'
import { GaCap, GaBtn } from '@/components/ui-v2'
import { GaAuthShell, GaField, AuthErrorBanner, EMAIL_RE } from '../authShared'
import { MfaLoginStep } from './MfaLoginStep'
import { DeviceOtpStep } from './DeviceOtpStep'

// ─────────────────────────────────────────────────────────────────────────────
// Đăng nhập (GaLogin) — Galerie 2.0 reskin of /login. Plumbing reused 1:1 (zero
// backend): POST /auth/login → setTokens + setOrg + recordTokenRefresh + locale
// cookie → GET /auth/me → role redirect. PostHog identify + push reg are
// fire-and-forget after navigation (mirrors legacy login).
//
// Redirect targets land users in the v2 home that EXISTS today:
//   ADMIN → /v2/admin/users (the admin dashboard index is not built yet) ·
//   org OWNER/ADMIN → /v2/org · TEACHER → /v2/teacher.
//   STUDENT → /v2/student/dashboard (the working v2 student home).
//
// Toàn bộ chuỗi hiển thị lấy từ next-intl ('v2.auth.login.…'): đây là bề mặt đăng nhập DUY NHẤT
// sau khi cây v1 bị xoá, mà /login cũ mới là trang có 3 thứ tiếng — hard-code tiếng Việt ở đây
// đồng nghĩa với việc người dùng EN/DE mất bản dịch ngay lúc v1 biến mất.
//
// 2FA ADMIN (09/11/2026): /auth/login có thể trả THỬ THÁCH { mfaRequired, mfaToken, enrolled, emailHint }
// thay cho phiên — KHÔNG token, nên tuyệt đối không setTokens. Trang chuyển sang <MfaLoginStep> (cùng
// khung GaAuthShell); khi bước 2FA trả phiên thì đi chung phần đuôi `finishLogin` với đăng nhập thường.
//
// ĐÃ BỎ: checkbox "Ghi nhớ đăng nhập" và nút "Đăng nhập với Google".
//   · Checkbox chỉ có `defaultChecked` — không state, không handler, không ai đọc. Phiên đăng nhập
//     do `lib/authSession.ts` quyết định (access token → sessionStorage + cookie phiên; refresh
//     token → cookie HttpOnly dài hạn do backend đặt) và KHÔNG có chế độ "không nhớ" để tắt. Giữ
//     lại một ô tick vô hiệu là hứa với người dùng một quyền kiểm soát không tồn tại.
//   · Google SSO: backend không có endpoint OAuth nào (xem AuthController) → nút giả, đã gỡ.
// "Quên mật khẩu?" thì NGƯỢC LẠI: backend đã có /auth/forgot-password + /auth/reset-password nên
// nút này nay trỏ vào luồng thật ở /v2/forgot-password thay vì toast "sắp ra mắt".
// ─────────────────────────────────────────────────────────────────────────────

type FieldErrors = Record<string, string>

// ─── Maintenance Banner ──────────────────────────────────────────────────────
// Công cụ VẬN HÀNH (port từ /login legacy — mất nó là mất đường báo bảo trì cho người dùng).
// Cách bật/tắt:
//   - Truyền build arg khi dựng image frontend (biến NEXT_PUBLIC_ nhúng lúc build):
//       NEXT_PUBLIC_MAINTENANCE_MESSAGE="Máy chủ đang bảo trì từ 02:00–04:00 (giờ VN). Vui lòng thử lại sau."
//   - Để trống ("") hoặc xóa biến để ẩn banner.
// Nội dung thông báo do người vận hành viết (không qua i18n — họ tự chọn ngôn ngữ); chỉ tiêu đề và
// nhãn nút đóng là dịch được.
const MAINTENANCE_MSG = process.env.NEXT_PUBLIC_MAINTENANCE_MESSAGE ?? ''

function MaintenanceBanner() {
  const t = useTranslations('v2.auth')
  const [visible, setVisible] = useState(true)
  if (!MAINTENANCE_MSG || !visible) return null
  return (
    <div
      className="mb-5 flex items-start gap-2.5 rounded-ga px-4 py-3.5"
      style={{ background: 'var(--ga-yellow-soft)', border: '1px solid var(--ga-gold)' }}
      role="alert"
      aria-live="polite"
    >
      <span className="relative mt-0.5 flex shrink-0">
        <span className="absolute inline-flex h-[18px] w-[18px] animate-ping rounded-full bg-ga-gold opacity-60" />
        <span className="relative inline-flex h-[18px] w-[18px] items-center justify-center rounded-full bg-ga-gold">
          <TriangleAlert size={11} className="text-ga-ink" aria-hidden />
        </span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="ga-ui m-0 text-[13px] font-semibold text-ga-ink">{t('maintenance.title')}</p>
        <p className="m-0 mt-0.5 text-[12.5px] leading-relaxed text-ga-muted">{MAINTENANCE_MSG}</p>
      </div>
      <button
        type="button"
        onClick={() => setVisible(false)}
        aria-label={t('maintenance.dismiss')}
        className="mt-0.5 shrink-0 rounded-full p-0.5 text-ga-muted transition-colors hover:text-ga-ink"
      >
        <X size={16} aria-hidden />
      </button>
    </div>
  )
}

export default function V2LoginPage() {
  const t = useTranslations('v2.auth')
  const router = useRouter()
  const { trackEvent, identifyUser } = useTracking()
  const setOrg = useUserStore((s) => s.setOrg)
  const setUser = useUserStore((s) => s.setUser)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errs, setErrs] = useState<FieldErrors>({})
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [mfa, setMfa] = useState<MfaChallenge | null>(null)
  const [deviceChallenge, setDeviceChallenge] = useState<DeviceOtpChallenge | null>(null)
  // ?reason=mfa — lib/api.ts đá về đây khi phiên quản trị thiếu/quá hạn 2FA. Đọc sau mount (không đọc
  // location lúc render: prerender không có window, lệch hydrate).
  const [mfaNotice, setMfaNotice] = useState(false)
  useEffect(() => {
    setMfaNotice(new URLSearchParams(window.location.search).get('reason') === 'mfa')
  }, [])

  /**
   * Phần đuôi DÙNG CHUNG của mọi đường có phiên (mật khẩu thường, hoặc sau bước 2FA): lưu token → org →
   * mốc refresh → cookie locale → /auth/me → store → điều hướng. Ném lỗi cho người gọi tự hiển thị.
   */
  const finishLogin = async (data: AuthSession) => {
    setTokens(data)
    setOrg({ orgId: data.orgId ?? null, orgRole: data.orgRole ?? null })
    recordTokenRefresh()
    if (data.locale && ['vi', 'en', 'de'].includes(data.locale)) {
      document.cookie = `locale=${data.locale};path=/;max-age=31536000;SameSite=Lax`
    }

    const { data: user } = await api.get('/auth/me')
    // Populate the user store so shared screens (sidebar name/email, dashboard
    // greeting, achievements self-highlight) have an identity to read.
    setUser({
      // AuthResponse exposes the id as `userId` (not `id`); reading `user.id` here
      // stored the literal string "undefined" and broke PostHog identify + any
      // client-side id usage. Map from the correct field.
      id: String(user.userId),
      email: user.email,
      roles: [String(user.role)],
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
    })
    // Bản đồ vai trò → trang chủ dùng chung với /login (@/lib/roleRouting): ADMIN → /v2/admin/users
    // (chưa có trang index), OWNER/MANAGER → /v2/org (console trung tâm), TEACHER legacy mang
    // orgRole OWNER/MANAGER cũng vào console, còn lại → /v2/student/dashboard.
    //
    // `?next=` (middleware đặt khi đá người CHƯA đăng nhập ra khỏi một trang cần quyền) được ưu
    // tiên hơn bản đồ trên — thiếu nhánh này thì mọi deep-link đều bị nuốt, ai cũng rơi về trang
    // chủ theo vai trò. Đọc thẳng `window.location` thay vì `useSearchParams()`: hook đó buộc
    // component phải nằm trong <Suspense>, mà khi đó Next chỉ prerender nổi phần fallback → bề mặt
    // đăng nhập DUY NHẤT của cả app chớp trắng rồi mới hydrate. Handler này chỉ chạy trên trình
    // duyệt nên đọc location là an toàn tuyệt đối với prerender.
    const next = safeNext(new URLSearchParams(window.location.search).get('next'))
    // Cổng quay lại (Đợt 0 onboarding, 17/09): học viên bỏ dở phễu rồi đăng nhập lại
    // trước đây rơi thẳng vào dashboard rỗng — chỉ 5 trang luyện tập mới kiểm `hasPlan`.
    // Hỏi /onboarding/context (Đợt 5 — cùng `hasPlan` với /status, thêm cửa vào để phễu rẽ
    // bản rút gọn cho học viên trung tâm; class-level STUDENT nên chỉ hỏi khi đúng vai) và đưa
    // họ về phễu. Lỗi mạng ở đây KHÔNG được chặn đăng nhập → coi như có plan.
    const hasPlan = user.role === 'STUDENT' && !next
      ? await api.get<{ hasPlan: boolean }>('/onboarding/context').then((r) => r.data?.hasPlan !== false, () => true)
      : true
    router.replace(next ?? landingAfterLogin(user.role, { orgRole: data.orgRole, hasPlan }))

    identifyUser(String(user.userId), { email: user.email, name: user.displayName, role: user.role, locale: user.locale })
    trackEvent('login_success', { role: user.role })
    registerPushNotifications()
  }

  const submit = async () => {
    if (loading) return
    const e: FieldErrors = {}
    if (!email.trim()) e.email = t('login.emailRequired')
    else if (!EMAIL_RE.test(email)) e.email = t('login.emailInvalid')
    if (!password) e.password = t('login.passwordRequired')
    setErrs(e)
    if (Object.keys(e).length) return

    setLoading(true)
    setError('')
    trackEvent('login_started', { method: 'email' })
    try {
      // Clear any stale tokens before login (prevents an expired token in the header).
      clearTokens()
      // Trim only — drop stray leading/trailing whitespace (autofill/paste). We deliberately do NOT
      // lowercase here: the backend now matches email case-insensitively, and lowercasing client-side
      // would break users whose email was historically stored mixed-case while an older, still
      // case-sensitive backend is live during a rollout. Trimming is safe against any backend version.
      const { data } = await api.post('/auth/login', { email: email.trim(), password })
      if (isMfaChallenge(data)) {
        // Mật khẩu đúng nhưng chưa có phiên: sang bước 2FA. Xoá mật khẩu khỏi bộ nhớ trang.
        setPassword('')
        setMfa(data)
        setMfaNotice(false)
        setLoading(false)
        trackEvent('login_mfa_required', { enrolled: data.enrolled })
        return
      }
      if (isDeviceOtpChallenge(data)) {
        setPassword('')
        setDeviceChallenge(data)
        setMfaNotice(false)
        setLoading(false)
        trackEvent('login_device_otp_required', { limit: data.trustedDeviceLimit })
        return
      }
      await finishLogin(data)
    } catch (err: unknown) {
      const res = (err as { response?: { data?: { detail?: string; errors?: FieldErrors } } })?.response?.data
      if (res?.errors) setErrs(res.errors)
      else if (problemCode(err) === MFA_ERROR.NOT_CONFIGURED) {
        setError(t('mfa.errors.notConfigured'))
        trackEvent('login_failed', { reason: MFA_ERROR.NOT_CONFIGURED })
      } else {
        setError(res?.detail ?? t('login.failed'))
        trackEvent('login_failed', { reason: res?.detail ?? 'unknown' })
      }
      setLoading(false)
    }
  }

  if (mfa) {
    return (
      <GaAuthShell>
        <MfaLoginStep
          challenge={mfa}
          onSession={finishLogin}
          onRestart={() => {
            setMfa(null)
            setError('')
            clearTokens()
          }}
        />
      </GaAuthShell>
    )
  }

  if (deviceChallenge) {
    return (
      <GaAuthShell>
        <DeviceOtpStep
          challenge={deviceChallenge}
          onSession={finishLogin}
          onRestart={() => {
            setDeviceChallenge(null)
            setError('')
            clearTokens()
          }}
        />
      </GaAuthShell>
    )
  }

  return (
    <GaAuthShell showAppStoreFooter>
      <GaCap className="mb-2.5 block">{t('login.cap')}</GaCap>
      <h1 className="m-0 mb-2 font-ga-display text-ga-m-h1-m font-semibold text-ga-ink sm:text-ga-m-h1-t">{t('login.title')}</h1>
      <p className="m-0 mb-6 text-ga-body-lg text-ga-muted">{t('login.subtitle')}</p>

      <MaintenanceBanner />

      {mfaNotice && !error && (
        <AuthErrorBanner>
          <strong>{t('mfa.reasonMfa')}</strong>
        </AuthErrorBanner>
      )}

      {error && (
        <AuthErrorBanner>
          <strong>{error}</strong>{' '}
          {/* t.rich giữ trật tự câu theo từng ngôn ngữ — cắt chuỗi thành prefix/link/suffix sẽ vỡ ở DE. */}
          {t.rich('login.errorHelp', {
            reset: (chunks) => (
              <Link href="/v2/forgot-password" className="underline">
                {chunks}
              </Link>
            ),
          })}
        </AuthErrorBanner>
      )}

      {/* <form> + nút type="submit": /login legacy là form thật (handleSubmit(e: FormEvent)), nên Enter
          trong ô mật khẩu là cách đăng nhập của rất nhiều người — và trình quản lý mật khẩu chỉ nhận
          diện/điền cặp email+mật khẩu khi chúng nằm trong một <form>. Bản v2 dựng bằng <div> + onClick
          đã đánh rơi cả hai; sau khi v1 bị xoá thì đây là bề mặt đăng nhập DUY NHẤT, không được thiếu.
          `noValidate` để validation của TA (thông báo đã i18n) chạy, không phải bong bóng native. */}
      <form
        onSubmit={(e) => { e.preventDefault(); void submit() }}
        noValidate
      >
        <GaField
          name="email"
          label={t('login.emailLabel')}
          type="email"
          placeholder={t('login.emailPlaceholder')}
          autoComplete="email"
          value={email}
          onChange={(v) => { setEmail(v); setErrs((x) => ({ ...x, email: '' })) }}
          error={errs.email}
          required
        />
        <GaField
          name="password"
          label={t('login.passwordLabel')}
          type="password"
          placeholder={t('login.passwordPlaceholder')}
          autoComplete="current-password"
          value={password}
          onChange={(v) => { setPassword(v); setErrs((x) => ({ ...x, password: '' })) }}
          error={errs.password}
          required
        />

        <div className="mb-5 mt-1 flex justify-end">
          <Link
            href="/v2/forgot-password"
            className="ga-ui inline-flex min-h-10 items-center text-ga-small text-ga-muted underline transition-colors hover:text-ga-ink lg:min-h-0"
          >
            {t('login.forgot')}
          </Link>
        </div>

        <GaBtn
          type="submit"
          variant="yellow"
          size="lg"
          className="ga-btn-gleam mb-4 w-full"
          loading={loading}
          disabled={loading}
        >
          {loading ? t('login.submitting') : t('login.submit')}
        </GaBtn>
      </form>

      <div className="mt-6 border-t border-ga-border pt-5 text-center text-ga-body text-ga-muted">
        {t('login.noAccount')}{' '}
        <Link href="/v2/register" className="font-bold text-ga-ink underline">
          {t('login.registerCta')}
        </Link>
      </div>
    </GaAuthShell>
  )
}
