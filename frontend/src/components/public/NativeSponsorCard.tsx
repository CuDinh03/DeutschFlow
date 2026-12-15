'use client'

import * as React from 'react'
import { ExternalLink } from 'lucide-react'
import { cn } from '@/lib/utils'

export type WebSponsorSurface = 'WEB_CAM_NANG' | 'WEB_HOC_NGHE' | 'WEB_PHONG_VAN'

interface SponsorPlacement {
  id: number
  slug: string
  sponsorName: string
  badgeLabel: string
  headline: string
  body: string
  ctaLabel: string
  targetUrl: string
  houseAd: boolean
}

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || '/api').replace(/\/+$/, '')

function isSafeUrl(url: string): boolean {
  const u = url.trim()
  return u.startsWith('https://') || (u.startsWith('/') && !u.startsWith('//'))
}

function sendSponsorEvent(
  placementId: number,
  eventType: 'IMPRESSION' | 'CLICK',
  surface: WebSponsorSurface,
  occupation?: string,
) {
  try {
    void fetch(`${API_BASE}/public/sponsors/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        placementId,
        eventType,
        surface,
        occupationCode: occupation ?? null,
      }),
      keepalive: true,
    })
  } catch {
    /* non-blocking */
  }
}

/**
 * Thẻ tài trợ ngữ cảnh chuẩn Warm Modern v3.4 (Wave 2 — Direct Sponsor).
 * - Chỉ hiển thị khi backend có chiến dịch đang hoạt động; nếu 204/lỗi thì tự ẩn hoàn toàn (không chừa ô trống).
 * - Gắn nhãn minh bạch `Đối tác tài trợ`, không dùng script quảng cáo bên thứ 3.
 */
export function NativeSponsorCard({
  surface,
  occupation,
  className,
}: {
  surface: WebSponsorSurface
  occupation?: string
  className?: string
}) {
  const [item, setItem] = React.useState<SponsorPlacement | null>(null)
  const trackedRef = React.useRef<number | null>(null)

  React.useEffect(() => {
    let active = true
    const qs = new URLSearchParams({ surface })
    if (occupation) qs.set('occupation', occupation)
    void fetch(`${API_BASE}/public/sponsors/active?${qs.toString()}`)
      .then((res) => (res.status === 200 ? (res.json() as Promise<SponsorPlacement>) : null))
      .then((data) => {
        if (!active || !data || !isSafeUrl(data.targetUrl)) return
        setItem(data)
        if (trackedRef.current !== data.id) {
          trackedRef.current = data.id
          sendSponsorEvent(data.id, 'IMPRESSION', surface, occupation)
        }
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [surface, occupation])

  if (!item) return null

  const external = item.targetUrl.startsWith('https://')

  return (
    <aside
      aria-label={`${item.badgeLabel}: ${item.sponsorName}`}
      className={cn(
        'rounded-ga-xl border border-ga-border bg-ga-surface-2 p-5 shadow-ga-sm',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-ga-pill border border-ga-border-strong bg-ga-card px-2.5 py-0.5 text-ga-eyebrow uppercase text-ga-muted">
          {item.badgeLabel || 'Đối tác tài trợ'}
        </span>
        <span className="text-ga-caption font-medium text-ga-muted">{item.sponsorName}</span>
      </div>
      <p className="mt-2.5 font-ga-display text-ga-h3 font-medium text-ga-ink">{item.headline}</p>
      <p className="mt-1.5 text-ga-small text-ga-muted">{item.body}</p>
      <div className="mt-4">
        <a
          href={item.targetUrl}
          target={external ? '_blank' : undefined}
          rel={external ? 'noopener noreferrer sponsored' : undefined}
          onClick={() => sendSponsorEvent(item.id, 'CLICK', surface, occupation)}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-ga-pill border border-ga-border-strong bg-ga-card px-4 py-1.5 text-ga-small font-semibold text-ga-ink transition-colors hover:border-ga-ink hover:bg-ga-yellow-soft"
        >
          <span>{item.ctaLabel}</span>
          {external && <ExternalLink size={13} aria-hidden />}
        </a>
      </div>
    </aside>
  )
}
