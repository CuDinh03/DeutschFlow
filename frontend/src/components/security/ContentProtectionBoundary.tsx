'use client'

import * as React from 'react'
import { createPortal } from 'react-dom'
import { ShieldAlert } from 'lucide-react'
import { toast } from 'sonner'
import { currentUiLocale } from '@/lib/i18n/clientLocale'
import type { UiLocale } from '@/lib/i18n/format'
import { getSupportSession } from '@/lib/authSession'
import { useUserStore } from '@/stores/useUserStore'

export type ProtectionMode = 'workspace' | 'strict'

export interface ContentProtectionBoundaryProps {
  children: React.ReactNode
  /**
   * - `workspace`: chống sao chép, chuột phải, kéo thả, in/xuất PDF và phủ vân nước định danh.
   * - `strict`: kích hoạt thêm Màn chắn làm mờ tức thì (`Blur Shield`) khi mất tiêu điểm cửa sổ /
   *   bấm phím chụp màn hình (`PrintScreen`, `Cmd+Shift+3/4/5`, `Win+Shift+S`), khóa phím tắt DevTools,
   *   khóa `getDisplayMedia`, `captureStream` và Picture-in-Picture trên toàn web.
   */
  mode?: ProtectionMode
  /**
   * Quyền mở khóa chụp & quay màn hình DUY NHẤT dành cho Chủ dự án (`ADMIN` đã xác thực chữ ký RS256
   * tại `middleware.ts` qua cookie `df_owner_capture` / `auth_access` ADMIN / `SupportSession`).
   * Tuyệt đối không đọc từ `localStorage` hay cookie thường để không ai giả mạo được từ phía client.
   */
  ownerBypass?: boolean
  /**
   * Tắt lớp bảo vệ tại nút này (dùng cho trang công khai ngoài vùng học/thi) nhưng VẪN giữ
   * `ProtectionTreeContext` để truyền `ownerBypass` xuống các lớp `ContentProtectionBoundary` con.
   */
  disabled?: boolean
  /** Nhãn ngữ cảnh bổ sung trên vân nước (VD: mã đề / phiên thi). */
  watermarkContext?: string | null
  /** Bật kiểm thử Blur Shield trong môi trường unit test (`NODE_ENV === 'test'`). */
  enableShieldInTest?: boolean
  /** Callback tuỳ chọn khi phát hiện thao tác cố sao chép / chụp / quay màn hình. */
  onViolation?: (reason: 'copy' | 'print' | 'screenshot' | 'visibility' | 'display_media') => void
}

const COPY: Record<
  UiLocale,
  {
    copyBlocked: string
    printBlocked: string
    shieldTitle: string
    shieldBody: string
    shieldResume: string
    guestLabel: string
  }
> = {
  vi: {
    copyBlocked: 'Nội dung thuộc bản quyền myDeutschFlow — không hỗ trợ sao chép.',
    printBlocked: 'Không hỗ trợ in hoặc xuất PDF nội dung trên myDeutschFlow.',
    shieldTitle: 'Đang tạm ẩn màn hình để bảo vệ nội dung',
    shieldBody:
      'myDeutschFlow không cho phép chụp hoặc quay màn hình. Nội dung được che tự động khi cửa sổ rời tiêu điểm hoặc phát hiện công cụ ghi hình. Nhấn vào đây để tiếp tục.',
    shieldResume: 'Tiếp tục trên myDeutschFlow',
    guestLabel: 'MYDEUTSCHFLOW.COM · BẢN QUYỀN ĐƯỢC BẢO VỆ',
  },
  en: {
    copyBlocked: 'Content is protected by myDeutschFlow — copying is disabled.',
    printBlocked: 'Printing or exporting content to PDF is disabled on myDeutschFlow.',
    shieldTitle: 'Screen temporarily hidden for content protection',
    shieldBody:
      'Screenshots and screen recording are disabled on myDeutschFlow. Content is blurred when the window loses focus or capture tools are detected. Click here to continue.',
    shieldResume: 'Continue on myDeutschFlow',
    guestLabel: 'MYDEUTSCHFLOW.COM · PROTECTED CONTENT',
  },
  de: {
    copyBlocked: 'Inhalte sind durch myDeutschFlow geschützt — Kopieren ist deaktiviert.',
    printBlocked: 'Drucken oder PDF-Export ist auf myDeutschFlow deaktiviert.',
    shieldTitle: 'Bildschirm zum Schutz der Inhalte ausgeblendet',
    shieldBody:
      'Screenshots und Bildschirmaufnahmen sind auf myDeutschFlow deaktiviert. Klicken Sie hier, um fortzufahren.',
    shieldResume: 'Weiter auf myDeutschFlow',
    guestLabel: 'MYDEUTSCHFLOW.COM · URHEBERRECHTLICH GESCHÜTZT',
  },
}

interface ProtectionTreeState {
  ownerBypass: boolean
  hasParentGuard: boolean
  hasParentStrict: boolean
}

const ProtectionTreeContext = React.createContext<ProtectionTreeState>({
  ownerBypass: false,
  hasParentGuard: false,
  hasParentStrict: false,
})

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.closest('[data-allow-copy="true"]')) return true
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA') {
    const inp = target as HTMLInputElement | HTMLTextAreaElement
    return !inp.readOnly && !inp.disabled
  }
  return target.isContentEditable
}

function maskEmail(email: string | undefined | null): string {
  if (!email) return ''
  const [local, domain] = email.split('@')
  if (!domain) return email.slice(0, 4) + '***'
  const head = local.length <= 2 ? local[0] ?? '*' : local.slice(0, 3)
  return `${head}***@${domain}`
}

function toBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

function buildWatermarkSvgDataUri(line1: string, line2: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="340" height="210" viewBox="0 0 340 210">` +
    `<g transform="rotate(-23 170 105)" fill="rgb(23,22,21)" fill-opacity="0.045" font-family="system-ui,-apple-system,sans-serif" font-weight="600">` +
    `<text x="18" y="92" font-size="11.5" letter-spacing="0.04em">${esc(line1)}</text>` +
    `<text x="18" y="112" font-size="10" letter-spacing="0.06em">${esc(line2)}</text>` +
    `</g></svg>`
  return `url(data:image/svg+xml;base64,${toBase64Utf8(svg)})`
}

/**
 * Vân nước chéo định danh tài khoản, gắn trực tiếp lên `document.body` (ngoài cây Fiber React để việc
 * xoá node bằng DevTools không gây `NotFoundError` khi unmount) và tự phục hồi qua `MutationObserver`.
 */
function ForensicWatermark({ textLine1, textLine2 }: { textLine1: string; textLine2: string }) {
  const bgImage = React.useMemo(
    () => buildWatermarkSvgDataUri(textLine1, textLine2),
    [textLine1, textLine2],
  )

  React.useEffect(() => {
    if (typeof document === 'undefined') return

    const el = document.createElement('div')
    el.setAttribute('aria-hidden', 'true')
    el.setAttribute('data-df-watermark', 'true')

    const applyIntegrityStyles = () => {
      el.setAttribute('aria-hidden', 'true')
      el.setAttribute('data-df-watermark', 'true')
      el.removeAttribute('hidden')
      el.style.cssText = [
        'position: fixed !important',
        'inset: 0 !important',
        'z-index: 2147483640 !important',
        'pointer-events: none !important',
        'display: block !important',
        'visibility: visible !important',
        'opacity: 1 !important',
        `background-image: ${bgImage} !important`,
        'background-repeat: repeat !important',
      ].join('; ')
    }

    applyIntegrityStyles()
    document.body.appendChild(el)

    if (typeof MutationObserver === 'undefined') {
      return () => {
        if (el.parentNode) el.parentNode.removeChild(el)
      }
    }

    let restoring = false
    const guard = new MutationObserver(() => {
      if (restoring) return
      restoring = true
      if (!document.body.contains(el)) {
        applyIntegrityStyles()
        document.body.appendChild(el)
      } else {
        applyIntegrityStyles()
      }
      queueMicrotask(() => {
        restoring = false
      })
    })

    guard.observe(document.body, { childList: true })
    guard.observe(el, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] })

    return () => {
      guard.disconnect()
      if (el.parentNode) el.parentNode.removeChild(el)
    }
  }, [bgImage])

  return null
}

export function ContentProtectionBoundary({
  children,
  mode = 'workspace',
  ownerBypass = false,
  disabled = false,
  watermarkContext = null,
  enableShieldInTest = false,
  onViolation,
}: ContentProtectionBoundaryProps) {
  const parent = React.useContext(ProtectionTreeContext)
  const effectiveOwnerBypass = parent.ownerBypass || ownerBypass
  const isStrict = mode === 'strict'
  // Chỉ lớp bảo vệ ngoài cùng đang bật mới đăng ký listener toàn cục & vẽ vân nước để không nhân đôi.
  const isInactive = effectiveOwnerBypass || disabled
  const ownsBaseListeners = !isInactive && !parent.hasParentGuard
  const ownsStrictListeners = !isInactive && isStrict && !parent.hasParentStrict

  const user = useUserStore((s) => s.user)
  const [shieldReason, setShieldReason] = React.useState<'blur' | 'capture' | null>(null)
  const [mounted, setMounted] = React.useState(false)
  const holdUntilRef = React.useRef<number>(0)
  const violationRef = React.useRef(onViolation)
  violationRef.current = onViolation

  const [stampDate, setStampDate] = React.useState('')
  React.useEffect(() => {
    if (isInactive) return
    setMounted(true)
    const fmt = () => {
      const d = new Date()
      const pad = (n: number) => String(n).padStart(2, '0')
      setStampDate(`${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`)
    }
    fmt()
    const id = window.setInterval(fmt, 60_000)
    return () => window.clearInterval(id)
  }, [isInactive])

  const support = mounted && !isInactive ? getSupportSession() : null
  const watermarkLines = React.useMemo(() => {
    const copy = COPY[currentUiLocale()]
    if (support) {
      return {
        line1: `SUPPORT VIEW · ${maskEmail(support.targetEmail)}`,
        line2: `myDeutschFlow · ${stampDate}`,
      }
    }
    if (user?.id || user?.email) {
      const uid = user.id ? `#U${user.id}` : ''
      const mail = maskEmail(user.email)
      return {
        line1: [mail, uid, watermarkContext].filter(Boolean).join(' · '),
        line2: `myDeutschFlow.com · ${stampDate}`,
      }
    }
    return {
      line1: copy.guestLabel,
      line2: [watermarkContext, `myDeutschFlow.com · ${stampDate}`].filter(Boolean).join(' · '),
    }
  }, [support, user?.id, user?.email, watermarkContext, stampDate])

  // ── Lớp cơ sở: Chặn Copy / Cut / Drag / ContextMenu / Print / Save ───────────
  React.useEffect(() => {
    if (!ownsBaseListeners) return

    const notifyCopyBlocked = () => {
      toast.info(COPY[currentUiLocale()].copyBlocked, { id: 'df-copy-blocked', duration: 2400 })
      violationRef.current?.('copy')
    }

    const onCopyOrCut = (e: ClipboardEvent) => {
      if (isEditableElement(e.target)) return
      e.preventDefault()
      e.stopPropagation()
      try {
        e.clipboardData?.setData('text/plain', '')
      } catch {
        /* một số trình duyệt khóa clipboardData giả lập */
      }
      notifyCopyBlocked()
    }

    const onContextMenu = (e: MouseEvent) => {
      if (isEditableElement(e.target)) return
      e.preventDefault()
    }

    const onDragStart = (e: DragEvent) => {
      if (isEditableElement(e.target)) return
      e.preventDefault()
    }

    const onBeforePrint = () => {
      toast.warning(COPY[currentUiLocale()].printBlocked, { id: 'df-print-blocked', duration: 3000 })
      violationRef.current?.('print')
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase()
      const mod = e.ctrlKey || e.metaKey

      // Chặn Print (Ctrl/Cmd+P), Save trang (Ctrl/Cmd+S), View Source (Ctrl/Cmd+U).
      if (mod && (key === 'p' || key === 's' || key === 'u')) {
        e.preventDefault()
        e.stopPropagation()
        if (key === 'p') onBeforePrint()
        return
      }

      // Chặn Copy / Cut / Select-All ngoài ô nhập liệu.
      if (mod && (key === 'c' || key === 'x' || key === 'a') && !isEditableElement(e.target)) {
        e.preventDefault()
        e.stopPropagation()
        if (key === 'c' || key === 'x') notifyCopyBlocked()
      }
    }

    document.addEventListener('copy', onCopyOrCut, { capture: true })
    document.addEventListener('cut', onCopyOrCut, { capture: true })
    document.addEventListener('contextmenu', onContextMenu, { capture: true })
    document.addEventListener('dragstart', onDragStart, { capture: true })
    window.addEventListener('beforeprint', onBeforePrint)
    window.addEventListener('keydown', onKeyDown, { capture: true })

    return () => {
      document.removeEventListener('copy', onCopyOrCut, { capture: true })
      document.removeEventListener('cut', onCopyOrCut, { capture: true })
      document.removeEventListener('contextmenu', onContextMenu, { capture: true })
      document.removeEventListener('dragstart', onDragStart, { capture: true })
      window.removeEventListener('beforeprint', onBeforePrint)
      window.removeEventListener('keydown', onKeyDown, { capture: true })
    }
  }, [ownsBaseListeners])

  // ── Lớp chống Chụp & Quay màn hình toàn cục (chỉ mở cho Owner) ──────────────
  React.useEffect(() => {
    if (!ownsStrictListeners) return

    const triggerCaptureShield = () => {
      holdUntilRef.current = Date.now() + 2200
      setShieldReason('capture')
      violationRef.current?.('screenshot')
      try {
        void navigator.clipboard?.writeText('')
      } catch {
        /* không có quyền ghi clipboard thì bỏ qua */
      }
    }

    const onStrictKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase()
      const mod = e.ctrlKey || e.metaKey

      const isDevToolsShortcut =
        e.key === 'F12' ||
        (mod && e.shiftKey && (key === 'i' || key === 'j' || key === 'c')) ||
        (e.metaKey && e.altKey && (key === 'i' || key === 'j' || key === 'u'))
      if (isDevToolsShortcut) {
        e.preventDefault()
        e.stopPropagation()
        return
      }

      const isMacShot = e.metaKey && e.shiftKey && (key === '3' || key === '4' || key === '5' || key === '6')
      const isWinSnip = e.metaKey && e.shiftKey && key === 's'
      const isAltPrint = e.altKey && e.key === 'PrintScreen'
      if (e.key === 'PrintScreen' || isMacShot || isWinSnip || isAltPrint) {
        e.preventDefault()
        triggerCaptureShield()
      }
    }

    const onStrictKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen') {
        triggerCaptureShield()
      }
    }

    window.addEventListener('keydown', onStrictKeyDown, { capture: true })
    window.addEventListener('keyup', onStrictKeyUp, { capture: true })

    const isTestEnv = process.env.NODE_ENV === 'test' && !enableShieldInTest
    if (isTestEnv) {
      return () => {
        window.removeEventListener('keydown', onStrictKeyDown, { capture: true })
        window.removeEventListener('keyup', onStrictKeyUp, { capture: true })
      }
    }

    const clearIfAllowed = () => {
      if (Date.now() < holdUntilRef.current) return
      if (!document.hidden && document.hasFocus()) {
        setShieldReason(null)
      }
    }

    const onVisibility = () => {
      if (document.hidden) {
        setShieldReason('blur')
        violationRef.current?.('visibility')
      } else {
        clearIfAllowed()
      }
    }

    const onWindowBlur = () => {
      // Bấm vào iframe xem trước PDF hoặc widget Turnstile cùng trang sẽ bắn window.blur.
      if (document.activeElement?.tagName === 'IFRAME') return
      setShieldReason('blur')
    }

    const onWindowFocus = () => {
      clearIfAllowed()
    }

    const onEnterPiP = () => {
      if (document.pictureInPictureElement && typeof document.exitPictureInPicture === 'function') {
        void document.exitPictureInPicture().catch(() => {})
      }
    }

    // 1. Khóa API quay màn hình trình duyệt (getDisplayMedia).
    const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined
    const originalGetDisplayMedia = mediaDevices?.getDisplayMedia?.bind(mediaDevices)
    if (mediaDevices && originalGetDisplayMedia) {
      try {
        mediaDevices.getDisplayMedia = async () => {
          holdUntilRef.current = Date.now() + 2500
          setShieldReason('capture')
          violationRef.current?.('display_media')
          throw new DOMException('Screen recording is disabled on myDeutschFlow.', 'NotAllowedError')
        }
      } catch {
        /* một số môi trường đóng băng mediaDevices */
      }
    }

    // 2. Khóa captureStream() trên Canvas và MediaElement chống extension ghi luồng ngầm.
    const canvasProto = typeof HTMLCanvasElement !== 'undefined'
      ? (HTMLCanvasElement.prototype as HTMLCanvasElement & { captureStream?: (...args: unknown[]) => MediaStream })
      : undefined
    const origCanvasCapture = canvasProto?.captureStream
    if (canvasProto && origCanvasCapture) {
      try {
        canvasProto.captureStream = () => {
          throw new DOMException('Canvas stream capture is disabled.', 'NotAllowedError')
        }
      } catch {
        /* bỏ qua */
      }
    }

    const mediaProto = typeof HTMLMediaElement !== 'undefined'
      ? (HTMLMediaElement.prototype as HTMLMediaElement & { captureStream?: (...args: unknown[]) => MediaStream })
      : undefined
    const origMediaCapture = mediaProto?.captureStream
    if (mediaProto && origMediaCapture) {
      try {
        mediaProto.captureStream = () => {
          throw new DOMException('Media stream capture is disabled.', 'NotAllowedError')
        }
      } catch {
        /* bỏ qua */
      }
    }

    document.addEventListener('visibilitychange', onVisibility)
    document.addEventListener('enterpictureinpicture', onEnterPiP, { capture: true })
    window.addEventListener('blur', onWindowBlur)
    window.addEventListener('focus', onWindowFocus)

    return () => {
      window.removeEventListener('keydown', onStrictKeyDown, { capture: true })
      window.removeEventListener('keyup', onStrictKeyUp, { capture: true })
      document.removeEventListener('visibilitychange', onVisibility)
      document.removeEventListener('enterpictureinpicture', onEnterPiP, { capture: true })
      window.removeEventListener('blur', onWindowBlur)
      window.removeEventListener('focus', onWindowFocus)
      if (mediaDevices && originalGetDisplayMedia) {
        try {
          mediaDevices.getDisplayMedia = originalGetDisplayMedia
        } catch {
          /* bỏ qua */
        }
      }
      if (canvasProto && origCanvasCapture) {
        try {
          canvasProto.captureStream = origCanvasCapture
        } catch {
          /* bỏ qua */
        }
      }
      if (mediaProto && origMediaCapture) {
        try {
          mediaProto.captureStream = origMediaCapture
        } catch {
          /* bỏ qua */
        }
      }
    }
  }, [ownsStrictListeners, enableShieldInTest])

  const nextContextValue = React.useMemo<ProtectionTreeState>(
    () => ({
      ownerBypass: effectiveOwnerBypass,
      hasParentGuard: !effectiveOwnerBypass && (parent.hasParentGuard || !disabled),
      hasParentStrict: !effectiveOwnerBypass && (parent.hasParentStrict || (!disabled && isStrict)),
    }),
    [effectiveOwnerBypass, disabled, parent.hasParentGuard, parent.hasParentStrict, isStrict],
  )

  // Chủ dự án (ADMIN đã xác thực chữ ký RS256) hoặc trang công khai (`disabled=true`):
  // bỏ toàn bộ khóa/vân nước/Blur Shield, vẫn truyền `ownerBypass` xuống các boundary con.
  if (isInactive) {
    return (
      <ProtectionTreeContext.Provider value={nextContextValue}>
        {children}
      </ProtectionTreeContext.Provider>
    )
  }

  const dismissShield = () => {
    holdUntilRef.current = 0
    setShieldReason(null)
  }

  const localeCopy = COPY[currentUiLocale()]

  return (
    <ProtectionTreeContext.Provider value={nextContextValue}>
      <div
        data-content-guard="true"
        data-exam-protected="true"
        data-protection-mode={mode}
        className="contents"
      >
        {children}
      </div>

      {ownsBaseListeners && (
        <ForensicWatermark textLine1={watermarkLines.line1} textLine2={watermarkLines.line2} />
      )}

      {mounted && ownsStrictListeners && shieldReason !== null && typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={localeCopy.shieldTitle}
            data-testid="content-privacy-shield"
            onClick={dismissShield}
            style={{ zIndex: 2147483645 }}
            className="ga-scope df-loader-backdrop fixed inset-0 flex cursor-pointer items-center justify-center p-6"
          >
            <div className="max-w-md rounded-ga-lg border border-ga-border-strong bg-ga-card p-6 text-center shadow-ga-lg">
              <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-ga-pill bg-ga-yellow-soft text-ga-ink">
                <ShieldAlert size={22} aria-hidden />
              </div>
              <h2 className="font-ga-display text-ga-h3 text-ga-ink">{localeCopy.shieldTitle}</h2>
              <p className="mt-2 font-ga-ui text-ga-small text-ga-muted">{localeCopy.shieldBody}</p>
              <button
                type="button"
                onClick={dismissShield}
                className="mt-5 inline-flex min-h-11 items-center justify-center rounded-ga-pill bg-ga-yellow px-6 font-ga-ui text-ga-small font-semibold text-ga-ink transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus"
              >
                {localeCopy.shieldResume}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </ProtectionTreeContext.Provider>
  )
}
