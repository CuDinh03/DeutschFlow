'use client'

import * as React from 'react'

const BRAND_SUFFIX = 'myDeutschFlow'

/**
 * Đồng bộ `document.title` cho các màn hình Client Component bên trong `/v2/*` để người học/giáo viên
 * mở nhiều tab dễ phân biệt (`Hôm nay · myDeutschFlow`, `Luyện thi · myDeutschFlow`, ...).
 */
export function useV2DocumentTitle(rawTitle: React.ReactNode): void {
  const titleText = typeof rawTitle === 'string' ? rawTitle.trim() : ''
  React.useEffect(() => {
    if (!titleText || typeof document === 'undefined') return
    const formatted = titleText.includes(BRAND_SUFFIX) ? titleText : `${titleText} · ${BRAND_SUFFIX}`
    if (document.title !== formatted) {
      document.title = formatted
    }
  }, [titleText])
}

export function V2DocumentTitleSync({ title }: { title?: string | null }) {
  useV2DocumentTitle(title ?? '')
  return null
}

