import * as React from 'react'
import { cn } from '@/lib/utils'

export type AppStorePlacement =
  | 'header'
  | 'mobile_menu'
  | 'sticky_bar'
  | 'hero'
  | 'app_band'
  | 'learn_block'
  | 'footer'
  | 'brand_page'
  | 'about_page'
  | 'pricing_qr'
  | 'plans_band_qr'
  | 'free_grade_result'
  | 'report_page'
  | 'onboarding_gate'

/** Biểu tượng Apple đơn sắc dùng chung cho huy hiệu App Store (không phải icon trang trí, chỉ rõ nền tảng iOS). */
export function ApplePlatformMark({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      <path d="M16.365 12.633c.024 2.662 2.336 3.548 2.362 3.56-.02.062-.369 1.264-1.218 2.504-.733 1.072-1.494 2.14-2.693 2.162-1.178.022-1.557-.699-2.905-.699-1.347 0-1.77.677-2.883.721-1.156.044-2.037-1.16-2.776-2.228-1.511-2.185-2.666-6.173-1.115-8.867.77-1.338 2.147-2.186 3.64-2.208 1.136-.022 2.208.765 2.905.765.696 0 2.003-.946 3.377-.807.575.024 2.189.232 3.225 1.749-.084.052-1.925 1.123-1.919 3.348ZM14.152 6.08c.616-.746 1.031-1.784.918-2.82-.888.036-1.963.592-2.6 1.338-.571.66-1.071 1.716-.936 2.732.991.077 2.002-.504 2.618-1.25Z" />
    </svg>
  )
}
