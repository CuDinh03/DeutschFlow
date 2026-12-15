import React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const mockUser = { id: '1048', email: 'hocvien@example.com', roles: ['STUDENT'], displayName: 'Học Viên' }

vi.mock('@/stores/useUserStore', () => ({
  useUserStore: (sel: (s: { user: typeof mockUser }) => unknown) => sel({ user: mockUser }),
}))

import { ContentProtectionBoundary } from '@/components/security/ContentProtectionBoundary'
import { isPublicUnprotectedPath } from '@/lib/publicProtectionBypass'

describe('ContentProtectionBoundary — chống sao chép, chụp & quay màn hình toàn web (mở riêng cho Owner)', () => {
  it('chặn copy và contextmenu trên văn bản nhưng giữ nguyên thao tác trong textarea viết bài', () => {
    const onViolation = vi.fn()
    render(
      <ContentProtectionBoundary mode="strict" onViolation={onViolation}>
        <p data-testid="exam-passage">Lesen Sie den Text und lösen Sie die Aufgaben.</p>
        <div data-markable="true">
          <span data-testid="markable-line">Dieser Satz darf für Textmarker ausgewählt, aber nicht kopiert werden.</span>
        </div>
        <textarea aria-label="Bài viết Schreiben" defaultValue="Sehr geehrte Damen und Herren" />
      </ContentProtectionBoundary>,
    )

    const passage = screen.getByTestId('exam-passage')
    const copyOnPassage = new Event('copy', { bubbles: true, cancelable: true })
    passage.dispatchEvent(copyOnPassage)
    expect(copyOnPassage.defaultPrevented).toBe(true)
    expect(onViolation).toHaveBeenCalledWith('copy')

    // Vùng [data-markable="true"] của bút tô màu telc vẫn bị khóa trích xuất ra Clipboard
    const markable = screen.getByTestId('markable-line')
    const copyOnMarkable = new Event('copy', { bubbles: true, cancelable: true })
    markable.dispatchEvent(copyOnMarkable)
    expect(copyOnMarkable.defaultPrevented).toBe(true)

    const ctxMenu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    passage.dispatchEvent(ctxMenu)
    expect(ctxMenu.defaultPrevented).toBe(true)

    // Trong ô viết bài <textarea>, học viên vẫn tự chỉnh sửa bình thường
    const textarea = screen.getByLabelText('Bài viết Schreiben')
    const copyInTextarea = new Event('copy', { bubbles: true, cancelable: true })
    textarea.dispatchEvent(copyInTextarea)
    expect(copyInTextarea.defaultPrevented).toBe(false)
  })

  it('dựng vân nước định danh tài khoản và tự phục hồi qua MutationObserver nếu bị xóa khỏi DOM', async () => {
    render(
      <ContentProtectionBoundary mode="strict" watermarkContext="Telc B1 #12">
        <div>Nội dung đề</div>
      </ContentProtectionBoundary>,
    )

    const wm = await waitFor(() => document.querySelector('[data-df-watermark="true"]') as HTMLElement | null)
    expect(wm).not.toBeNull()
    const b64Match = wm!.style.backgroundImage.match(/base64,([^)"']+)/)
    expect(b64Match).not.toBeNull()
    const decodedSvg = atob(b64Match![1])
    expect(decodedSvg).toContain('hoc***@example.com')
    expect(decodedSvg).toContain('#U1048')

    // Giả lập người dùng mở DevTools xóa thẻ watermark khỏi document.body
    act(() => {
      wm!.remove()
    })

    await waitFor(() => {
      const revived = document.querySelector('[data-df-watermark="true"]')
      expect(revived).not.toBeNull()
    })
  })

  it('bật màn che mờ tức thì (Blur Shield) khi phát hiện phím PrintScreen hoặc cửa sổ mất tiêu điểm', () => {
    const onViolation = vi.fn()
    render(
      <ContentProtectionBoundary mode="strict" enableShieldInTest onViolation={onViolation}>
        <div>Câu hỏi bí mật</div>
      </ContentProtectionBoundary>,
    )

    expect(screen.queryByTestId('content-privacy-shield')).toBeNull()

    fireEvent.keyDown(window, { key: 'PrintScreen' })
    expect(screen.getByTestId('content-privacy-shield')).not.toBeNull()
    expect(onViolation).toHaveBeenCalledWith('screenshot')

    // Nhấn vào màn che để quay lại làm bài
    fireEvent.click(screen.getByTestId('content-privacy-shield'))
    expect(screen.queryByTestId('content-privacy-shield')).toBeNull()

    // Cửa sổ mất focus (VD: mở Snipping Tool / Cmd+Shift+4 / OBS) -> tự che mờ
    fireEvent.blur(window)
    expect(screen.getByTestId('content-privacy-shield')).not.toBeNull()
  })

  it('mở khóa hoàn toàn chụp, quay màn hình, copy và ẩn watermark khi ownerBypass=true (duy nhất Chủ dự án)', () => {
    render(
      <ContentProtectionBoundary mode="strict" ownerBypass enableShieldInTest>
        <ContentProtectionBoundary mode="strict" enableShieldInTest>
          <p data-testid="owner-view">Giao diện cho Chủ dự án chỉnh sửa & quay video</p>
        </ContentProtectionBoundary>
      </ContentProtectionBoundary>,
    )

    expect(document.querySelector('[data-df-watermark="true"]')).toBeNull()

    const text = screen.getByTestId('owner-view')
    const copyEvent = new Event('copy', { bubbles: true, cancelable: true })
    text.dispatchEvent(copyEvent)
    expect(copyEvent.defaultPrevented).toBe(false)

    fireEvent.keyDown(window, { key: 'PrintScreen' })
    fireEvent.blur(window)
    expect(screen.queryByTestId('content-privacy-shield')).toBeNull()
  })

  it('tắt hoàn toàn vân nước, chặn copy và Blur Shield khi disabled=true (trang công khai) nhưng vẫn truyền ownerBypass cho lớp con', () => {
    render(
      <ContentProtectionBoundary mode="strict" disabled enableShieldInTest>
        <p data-testid="public-copy">Nội dung công khai được phép sao chép</p>
      </ContentProtectionBoundary>,
    )

    expect(document.querySelector('[data-df-watermark="true"]')).toBeNull()
    const pub = screen.getByTestId('public-copy')
    const copyEvent = new Event('copy', { bubbles: true, cancelable: true })
    pub.dispatchEvent(copyEvent)
    expect(copyEvent.defaultPrevented).toBe(false)

    fireEvent.blur(window)
    expect(screen.queryByTestId('content-privacy-shield')).toBeNull()
  })

  it('disabled=true ở lớp gốc KHÔNG chặn lớp ContentProtectionBoundary con kích hoạt khi vào phòng thi', () => {
    render(
      <ContentProtectionBoundary mode="strict" disabled enableShieldInTest>
        <ContentProtectionBoundary mode="strict" enableShieldInTest>
          <p data-testid="inner-exam">Đề thi thử cần được bảo vệ</p>
        </ContentProtectionBoundary>
      </ContentProtectionBoundary>,
    )

    const exam = screen.getByTestId('inner-exam')
    const copyEvent = new Event('copy', { bubbles: true, cancelable: true })
    exam.dispatchEvent(copyEvent)
    expect(copyEvent.defaultPrevented).toBe(true)

    fireEvent.blur(window)
    expect(screen.getByTestId('content-privacy-shield')).not.toBeNull()
  })

  it('isPublicUnprotectedPath chỉ mở trang công khai & trang chia sẻ, vẫn khóa khu sau đăng nhập và phòng thi thử', () => {
    const publicPaths = [
      '/',
      '/en',
      '/de/',
      '/free-grade/',
      '/chi-phi',
      '/trung-tam/',
      '/en/schools',
      '/hoc-nghe/',
      '/en/vocational-training/',
      '/cam-nang/',
      '/cam-nang/phong-van-tieng-duc-nghe-bep/',
      '/phong-van/',
      '/de/phong-van/pflege/',
      '/luyen-thi/telc-b1/',
      '/report/abc123/',
      '/certificate/xyz789/',
      '/v2/login',
      '/v2/register',
      '/v2/verify-email',
      '/v2/onboarding',
      '/v2/onboarding/',
    ]
    for (const p of publicPaths) {
      expect(isPublicUnprotectedPath(p), p).toBe(true)
    }

    const protectedPaths = [
      '/v2/onboarding/mock-exam',
      '/v2/student',
      '/v2/student/mock-exam/oral',
      '/v2/teacher/classes',
      '/v2/org/dashboard',
      '/v2/admin',
      '/v2/profile',
      '/v2/payment',
      '/phieu/abc123/',
      null,
      undefined,
    ]
    for (const p of protectedPaths) {
      expect(isPublicUnprotectedPath(p), String(p)).toBe(false)
    }
  })
})
