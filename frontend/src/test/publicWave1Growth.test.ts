import { describe, expect, it } from 'vitest'
import { evaluateTelcB1Scores } from '@/components/marketing/TelcB1ScoreCalculator'
import { detectArticle } from '@/components/marketing/PublicVocabFinder'
import { buildLlmsFullTxt, buildLlmsTxt } from '@/lib/llmsTxt'
import { isPublicUnprotectedPath } from '@/lib/publicProtectionBypass'

describe('Wave 1 Web — Lead Magnet 0đ AI & AEO', () => {
  it('evaluateTelcB1Scores kiểm tra đúng ngưỡng 60% ở CẢ hai cụm Viết (135/225) và Nói (45/75)', () => {
    const pass = evaluateTelcB1Scores({
      lesen: 50,
      sprachbausteine: 21,
      hoeren: 45,
      schreiben: 30,
      sprechen: 50,
    })
    expect(pass.writtenTotal).toBe(146)
    expect(pass.oralTotal).toBe(50)
    expect(pass.grandTotal).toBe(196)
    expect(pass.passed).toBe(true)
    expect(pass.gradeLabel).toContain('Ausreichend')

    // Tổng >= 180 nhưng Nói < 45 vẫn phải tính là Chưa đạt
    const failOral = evaluateTelcB1Scores({
      lesen: 70,
      sprachbausteine: 27,
      hoeren: 65,
      schreiben: 40,
      sprechen: 40,
    })
    expect(failOral.grandTotal).toBe(242)
    expect(failOral.writtenPassed).toBe(true)
    expect(failOral.oralPassed).toBe(false)
    expect(failOral.passed).toBe(false)
    expect(failOral.oralGap).toBe(5)
    expect(failOral.weakestPart.key).toBe('sprechen')

    // Tổng >= 270 và cả hai cụm đạt -> Sehr gut
    const top = evaluateTelcB1Scores({
      lesen: 70,
      sprachbausteine: 27,
      hoeren: 70,
      schreiben: 42,
      sprechen: 70,
    })
    expect(top.passed).toBe(true)
    expect(top.gradeLabel).toContain('Sehr gut')
  })

  it('detectArticle nhận diện chính xác der / die / das', () => {
    expect(detectArticle('der Befund')).toBe('der')
    expect(detectArticle('die Arztpraxis')).toBe('die')
    expect(detectArticle('das Wartezimmer')).toBe('das')
    expect(detectArticle('Mise en place')).toBe('other')
  })

  it('llms.txt và llms-full.txt chứa công cụ miễn phí mới, 6 bài Cẩm nang và không vi phạm Sổ lời hứa', () => {
    const shortTxt = buildLlmsTxt()
    const fullTxt = buildLlmsFullTxt()
    expect(shortTxt).toContain('/tra-tu/')
    expect(shortTxt).toContain('/trung-tam/lo-trinh-chay-thu/')
    expect(shortTxt).toContain('/llms-full.txt')
    expect(fullTxt).toContain('Chi tiết cấu trúc kỳ thi')
    expect(fullTxt).toContain('phong-van-tro-ly-y-khoa-mfa')
    expect(fullTxt).toContain('phong-van-tho-lam-banh-baecker')
    expect(fullTxt).not.toMatch(/không cần thẻ|credit card|từ 249\.000₫/i)
  })

  it('/tra-tu/ và /trung-tam/lo-trinh-chay-thu/ được mở ngoài ContentProtectionBoundary', () => {
    expect(isPublicUnprotectedPath('/tra-tu/')).toBe(true)
    expect(isPublicUnprotectedPath('/trung-tam/lo-trinh-chay-thu/')).toBe(true)
  })
})
