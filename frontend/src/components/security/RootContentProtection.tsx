'use client'

import * as React from 'react'
import { usePathname } from 'next/navigation'
import { isPublicUnprotectedPath } from '@/lib/publicProtectionBypass'
import { ContentProtectionBoundary } from './ContentProtectionBoundary'

/**
 * Ranh giới bảo vệ ở `RootLayout`: tự động tắt toàn bộ vân nước, chặn copy và Blur Shield
 * trên 15 nhóm trang công khai trước đăng nhập & trang chia sẻ (`/report/*`, `/certificate/*`),
 * đồng thời giữ nguyên bảo vệ `strict` cho không gian học/thi sau đăng nhập và luôn truyền
 * `ownerBypass` xuống các `ContentProtectionBoundary` con.
 */
export function RootContentProtection({
  ownerBypass,
  children,
}: {
  ownerBypass: boolean
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const isPublic = isPublicUnprotectedPath(pathname)

  return (
    <ContentProtectionBoundary mode="strict" ownerBypass={ownerBypass} disabled={isPublic}>
      {children}
    </ContentProtectionBoundary>
  )
}
