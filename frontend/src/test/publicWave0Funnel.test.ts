import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { OG_VERSION } from '@/lib/ogImage'

const SRC = join(__dirname, '..')
const read = (...parts: string[]) => readFileSync(join(SRC, ...parts), 'utf8')

describe('Wave 0 — Xưởng Web SEO, OG & phễu Web -> App / B2B', () => {
  it('ảnh OG /og/free-grade.png tuân thủ Sổ lời hứa (không còn cụm cấm) và đã tăng OG_VERSION', () => {
    const ogRoute = read('app', 'og', '[page]', 'route.tsx')
    expect(ogRoute).not.toMatch(/theo tiêu chí Goethe\/telc|trong 15 giây|không cần đăng ký/i)
    expect(ogRoute).toContain('thang 100')
    expect(Number(OG_VERSION)).toBeGreaterThanOrEqual(3)
  })

  it('RootLayout dùng RootContentProtection thay vì khóa cứng ContentProtectionBoundary trên mọi trang công khai', () => {
    const layout = read('app', 'layout.tsx')
    expect(layout).toContain('RootContentProtection')
    expect(layout).not.toContain('<ContentProtectionBoundary mode="strict"')
  })

  it('các điểm rơi Web -> App Desktop đã gắn AppStoreQrBox', () => {
    expect(read('app', 'chi-phi', 'page.tsx')).toContain('AppStoreQrBox')
    expect(read('components', 'landing-v2', 'PlansPreviewBand.tsx')).toContain('AppStoreQrBox')
    expect(read('app', 'free-grade', 'client-page.tsx')).toContain('AppStoreQrBox')
    expect(read('app', 'report', '[token]', 'page.tsx')).toContain('AppStoreQrBox')
    expect(read('app', 'v2', 'onboarding', 'page.tsx')).toContain('AppStoreQrBox')
  })

  it('nối link B2B sang /trung-tam/#dat-lich trên /free-grade/ và /luyen-thi/', () => {
    expect(read('app', 'free-grade', 'client-page.tsx')).toContain('/trung-tam/#dat-lich')
    expect(read('app', 'luyen-thi', 'page.tsx')).toContain('/trung-tam/#dat-lich')
  })
})
