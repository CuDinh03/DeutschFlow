'use client'

import * as React from 'react'
import { ExternalLink } from 'lucide-react'
import { useTracking } from '@/hooks/useTracking'
import { cn } from '@/lib/utils'
import { ApplePlatformMark, type AppStorePlacement } from './applePlatform'
import { APP_STORE_URL } from './links'

/**
 * Thẻ mã QR tải ứng dụng iPhone (`id6785281013`) dành cho người xem trên máy tính (Wave 0 — W0-3).
 *
 * - Dùng dynamic `import('qrcode')` để không tăng bundle JS trang đầu.
 * - Trên Desktop (`sm+`): hiện mã QR quét bằng camera iPhone kèm link mở App Store trực tiếp.
 * - Trên Mobile (`< sm`): ẩn mã QR (không cần tự quét màn hình của mình) và hiện nút mở thẳng App Store.
 * - Giữ đúng Sổ lời hứa: chỉ ứng dụng iPhone trên App Store; Android và máy tính dùng bản web.
 */
export interface AppStoreQrBoxProps {
  placement: AppStorePlacement
  eyebrow?: string
  title?: string
  description?: string
  ctaLabel?: string
  compact?: boolean
  desktopOnly?: boolean
  className?: string
}

let cachedQrDataUrl: string | null = null
let pendingQrPromise: Promise<string | null> | null = null

function loadAppStoreQrDataUrl(): Promise<string | null> {
  if (cachedQrDataUrl) return Promise.resolve(cachedQrDataUrl)
  if (!pendingQrPromise) {
    pendingQrPromise = import('qrcode')
      .then((mod) =>
        mod.default.toDataURL(APP_STORE_URL, {
          width: 176,
          margin: 1,
          errorCorrectionLevel: 'M',
        }),
      )
      .then((url) => {
        cachedQrDataUrl = url
        return url
      })
      .catch(() => null)
  }
  return pendingQrPromise
}

export function AppStoreQrBox({
  placement,
  eyebrow = 'Ứng dụng iPhone · App Store',
  title = 'Quét mã để mở myDeutschFlow trên iPhone',
  description = 'Dùng camera iPhone quét mã QR để tải ứng dụng chính thức trên App Store. Android và máy tính tiếp tục dùng bản web.',
  ctaLabel = 'Mở trên App Store',
  compact = false,
  desktopOnly = false,
  className,
}: AppStoreQrBoxProps) {
  const { trackEvent } = useTracking()
  const [qrSrc, setQrSrc] = React.useState<string | null>(cachedQrDataUrl)

  React.useEffect(() => {
    let active = true
    if (!qrSrc) {
      void loadAppStoreQrDataUrl().then((url) => {
        if (active && url) setQrSrc(url)
      })
    }
    return () => {
      active = false
    }
  }, [qrSrc])

  const handleClick = React.useCallback(() => {
    trackEvent('landing_app_store_clicked', { placement })
  }, [trackEvent, placement])

  return (
    <aside
      aria-label={title}
      className={cn(
        'rounded-ga-lg border border-ga-border-strong bg-ga-card text-left shadow-ga-sm',
        compact ? 'p-4' : 'p-5 sm:p-6',
        desktopOnly ? 'hidden sm:flex' : 'flex',
        'flex-col gap-4 sm:flex-row sm:items-center',
        className,
      )}
    >
      <div
        className={cn(
          'hidden shrink-0 items-center justify-center overflow-hidden rounded-ga-md border border-ga-border bg-ga-card p-1.5 sm:flex',
          compact ? 'h-[88px] w-[88px]' : 'h-[108px] w-[108px]',
        )}
      >
        {qrSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={qrSrc}
            alt="Mã QR tải ứng dụng myDeutschFlow trên App Store"
            width={compact ? 76 : 96}
            height={compact ? 76 : 96}
            className="h-full w-full object-contain"
          />
        ) : (
          <div
            aria-hidden
            className="flex h-full w-full items-center justify-center rounded-ga-sm bg-ga-surface-2 text-ga-caption font-semibold text-ga-muted"
          >
            QR iOS
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <p className="inline-flex items-center gap-1.5 text-ga-eyebrow uppercase text-ga-muted">
          <ApplePlatformMark size={13} className="text-ga-ink" />
          {eyebrow}
        </p>
        <h3 className={cn('mt-1 font-semibold text-ga-ink', compact ? 'text-ga-small' : 'text-ga-h3')}>
          {title}
        </h3>
        <p className={cn('mt-1 text-ga-muted', compact ? 'text-ga-caption' : 'text-ga-small')}>
          {description}
        </p>
        <div className="mt-3">
          <a
            href={APP_STORE_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleClick}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-ga-pill border border-ga-border-strong bg-ga-surface-2 px-3.5 py-1.5 text-ga-caption font-semibold text-ga-ink transition-colors hover:border-ga-ink hover:bg-ga-yellow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus"
          >
            <ApplePlatformMark size={13} />
            <span>{ctaLabel}</span>
            <ExternalLink size={12} aria-hidden />
            <span className="sr-only"> (mở trong thẻ mới)</span>
          </a>
        </div>
      </div>
    </aside>
  )
}
