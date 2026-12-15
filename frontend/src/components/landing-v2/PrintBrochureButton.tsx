'use client'

import { Printer } from 'lucide-react'
import { GaBtn } from '@/components/ui-v2/GaBtn'

export function PrintBrochureButton() {
  return (
    <GaBtn type="button" variant="yellow" size="lg" className="ga-btn-gleam print:hidden" onClick={() => window.print()}>
      <Printer size={16} aria-hidden />
      In hoặc lưu PDF tài liệu này
    </GaBtn>
  )
}
