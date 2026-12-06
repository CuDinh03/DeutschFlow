import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import V2LoginPage from '@/app/v2/login/page'
import viAuth from '../../../messages/v2/auth.vi.json'
import chromeVi from '../../../messages/v2/chrome.vi.json'

const postMock = vi.fn()
const getMock = vi.fn()
const replaceMock = vi.fn()
const setTokensMock = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
}))

vi.mock('@/lib/api', () => ({
  default: {
    post: (...args: unknown[]) => postMock(...args),
    get: (...args: unknown[]) => getMock(...args),
  },
  problemCode: (e: { response?: { data?: { extensions?: { code?: string } } } }) =>
    e?.response?.data?.extensions?.code ?? null,
  apiMessage: () => 'Lỗi xác minh',
}))

vi.mock('@/lib/authSession', () => ({
  setTokens: (...args: unknown[]) => setTokensMock(...args),
  clearTokens: vi.fn(),
  recordTokenRefresh: vi.fn(),
}))

vi.mock('@/stores/useUserStore', () => ({
  useUserStore: (sel: (s: { setOrg: () => void; setUser: () => void }) => unknown) =>
    sel({ setOrg: vi.fn(), setUser: vi.fn() }),
}))

vi.mock('@/hooks/useTracking', () => ({
  useTracking: () => ({ trackEvent: vi.fn(), identifyUser: vi.fn() }),
}))

vi.mock('@/hooks/usePushNotifications', () => ({
  registerPushNotifications: vi.fn(),
}))

describe('V2LoginPage — bước OTP xác minh thiết bị thứ 4+ trong 30 ngày', () => {
  beforeEach(() => {
    postMock.mockReset()
    getMock.mockReset()
    replaceMock.mockReset()
    setTokensMock.mockReset()
  })

  it('chuyển sang màn nhập mã 6 số khi vượt trần 3 thiết bị tin cậy và hoàn tất đăng nhập sau khi xác minh đúng mã', async () => {
    postMock.mockImplementation((url: string) => {
      if (url === '/auth/login') {
        return Promise.resolve({
          data: {
            deviceVerificationRequired: true,
            challengeToken: 'dev-challenge-jwt',
            emailHint: 'h***@gmail.com',
            trustedDeviceLimit: 3,
          },
        })
      }
      if (url === '/auth/device/verify') {
        return Promise.resolve({
          data: {
            accessToken: 'verified-jwt',
            role: 'STUDENT',
            locale: 'vi',
          },
        })
      }
      return Promise.reject(new Error(`unexpected POST ${url}`))
    })
    getMock.mockImplementation((url: string) => {
      if (url === '/auth/me') {
        return Promise.resolve({
          data: { userId: 88, email: 'hv@gmail.com', role: 'STUDENT', displayName: 'Học Viên', locale: 'vi' },
        })
      }
      return Promise.resolve({ data: { hasPlan: true } })
    })

    render(
      <NextIntlClientProvider locale="vi" messages={{ v2: { ...viAuth, ...chromeVi } }}>
        <V2LoginPage />
      </NextIntlClientProvider>,
    )

    fireEvent.change(screen.getByLabelText(/^Email/i), { target: { value: 'hv@gmail.com' } })
    fireEvent.change(screen.getByLabelText(/^Mật khẩu/i), { target: { value: 'Password123!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }))

    await waitFor(() => {
      expect(screen.getByText('Nhập mã xác minh từ email')).toBeTruthy()
    })
    expect(screen.getByText(/h\*\*\*@gmail\.com/)).toBeTruthy()
    expect(setTokensMock).not.toHaveBeenCalled()

    const otpInput = screen.getByLabelText('Mã 6 chữ số')
    fireEvent.change(otpInput, { target: { value: '654321' } })

    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('/auth/device/verify', {
        challengeToken: 'dev-challenge-jwt',
        code: '654321',
      })
    })
    await waitFor(() => {
      expect(setTokensMock).toHaveBeenCalled()
      expect(replaceMock).toHaveBeenCalledWith('/v2/student/dashboard')
    })
  })
})
