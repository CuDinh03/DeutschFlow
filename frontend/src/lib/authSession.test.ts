import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { logout, clearTokens, setTokens, getAccessToken } from '@/lib/authSession'
import { COOKIE_SESSION_SENTINEL } from '@/lib/authCookieMeta'
import { saveOnboardingDraft, readOnboardingDraft, type OnboardingDraft } from '@/lib/onboardingDraft'

const DRAFT: OnboardingDraft = {
  motivation: 'JOB',
  goalType: 'WORK',
  currentLevel: 'A1',
  targetLevel: 'B1',
  industry: 'IT',
  examType: 'GOETHE',
  dailyGoalMinutes: 15,
}

/** localStorage/sessionStorage in-memory — jsdom ở repo này chỉ dựng một phần. */
function memoryStorage() {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    getItem: (k: string) => (store.has(k) ? (store.get(k) as string) : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v))
    },
    removeItem: (k: string) => {
      store.delete(k)
    },
    clear: () => {
      store.clear()
    },
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('sessionStorage', memoryStorage())
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
  // Phải có access token thật: logout() chỉ gọi /auth/logout khi getAccessToken()
  // trả về giá trị. Storage rỗng thì cả hai ca dưới đi tắt qua nhánh không-fetch
  // và ca "hỏng mạng" hoá ra chỉ là bản sao của ca trước.
  sessionStorage.setItem('accessToken', 'test-token')
  // logout() điều hướng bằng window.location.href; jsdom không cài navigation
  // nên thay bằng một object trơ để test không phụ thuộc chuyện đó.
  vi.stubGlobal('location', { href: '' })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('logout', () => {
  it('xoá draft onboarding để tài khoản sau không bị ghi đè hồ sơ', async () => {
    saveOnboardingDraft(DRAFT)
    expect(readOnboardingDraft()).toEqual(DRAFT)

    await logout()

    // Không chỉ là "người sau nhìn thấy": effect resume ở /v2/onboarding sẽ POST
    // draft này đè lên hồ sơ học của tài khoản kế tiếp trên cùng máy.
    expect(readOnboardingDraft()).toBeNull()
    expect(localStorage.getItem('df_onboarding_draft')).toBeNull()
  })

  it('vẫn xoá draft khi gọi API logout hỏng mạng', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('offline'))
    saveOnboardingDraft(DRAFT)

    await logout()

    // Khẳng định đã THẬT SỰ đi qua nhánh mạng, nếu không ca này chỉ lặp lại ca trên.
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(readOnboardingDraft()).toBeNull()
  })
})

describe('clearTokens', () => {
  it('KHÔNG đụng draft — hai trang đăng nhập gọi nó ngay trước POST /auth/login', () => {
    // Nếu clearTokens xoá draft thì khách điền xong phễu rồi bấm "đã có tài
    // khoản → đăng nhập" sẽ mất sạch câu trả lời. Ca này khoá lại ranh giới đó.
    saveOnboardingDraft(DRAFT)

    clearTokens()

    expect(readOnboardingDraft()).toEqual(DRAFT)
  })
})

describe('HttpOnly auth_access hardening', () => {
  it('setTokens KHÔNG ghi accessToken vào sessionStorage/localStorage và KHÔNG ghi auth_access vào document.cookie', () => {
    const cookieWrites: string[] = []
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      get: () => '',
      set: (v: string) => {
        cookieWrites.push(v)
      },
    })

    setTokens({ accessToken: 'header.payload.sig', role: 'STUDENT' })

    expect(sessionStorage.getItem('accessToken')).toBeNull()
    expect(localStorage.getItem('accessToken')).toBeNull()
    expect(cookieWrites.some((c) => c.startsWith('auth_access='))).toBe(false)
    expect(cookieWrites.some((c) => c.startsWith('auth_exp='))).toBe(true)
    expect(cookieWrites.some((c) => c.startsWith('auth_logged_in=1'))).toBe(true)
    expect(getAccessToken()).toBe('header.payload.sig')
    clearTokens()
  })

  it('tab mới chỉ có cookie auth_logged_in=1 (token thật nằm ở HttpOnly): getAccessToken trả sentinel và logout gọi server không kèm Bearer giả', async () => {
    clearTokens()
    sessionStorage.clear()
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      get: () => 'auth_logged_in=1; auth_role=STUDENT',
      set: () => {},
    })

    expect(getAccessToken()).toBe(COOKIE_SESSION_SENTINEL)

    await logout()

    expect(fetch).toHaveBeenCalledTimes(1)
    const [, init] = vi.mocked(fetch).mock.calls[0]
    expect(init?.credentials).toBe('include')
    expect((init?.headers as Record<string, string>)?.Authorization).toBeUndefined()
  })
})
