'use client'

import * as React from 'react'
import Link from 'next/link'
import { ArrowRight, RotateCcw } from 'lucide-react'
import { GaBtn } from '@/components/ui-v2/GaBtn'
import { START_HREF } from '@/components/landing-v2/links'

/**
 * Công cụ tính điểm đỗ `telc Deutsch B1` tương tác — Lead Magnet 0đ AI (Wave 1, W1-3a).
 *
 * Quy tắc chấm công khai của kỳ thi telc Deutsch B1 (tổng 300 điểm):
 * - Cụm Viết (Schriftliche Prüfung): tối đa 225 điểm = Lesen (75) + Sprachbausteine (30)
 *   + Hören (75) + Schreiben (45). Cần đạt ≥ 60% = 135 điểm.
 * - Cụm Nói (Mündliche Prüfung): tối đa 75 điểm (Sprechen 3 phần). Cần đạt ≥ 60% = 45 điểm.
 * - Phải đạt ≥ 60% ở CẢ hai cụm mới đỗ toàn bài (≥ 180/300):
 *   270–300: sehr gut · 240–269,5: gut · 210–239,5: befriedigend · 180–209,5: ausreichend.
 *
 * Lưu ý Sổ lời hứa: công cụ chỉ dùng để ước lượng, không liên kết với telc GmbH.
 */

export interface TelcB1Scores {
  lesen: number
  sprachbausteine: number
  hoeren: number
  schreiben: number
  sprechen: number
}

export interface TelcB1Result {
  writtenTotal: number
  oralTotal: number
  grandTotal: number
  writtenPassed: boolean
  oralPassed: boolean
  passed: boolean
  writtenGap: number
  oralGap: number
  gradeLabel: string
  weakestPart: { key: keyof TelcB1Scores; label: string; pct: number }
}

const PARTS: readonly {
  key: keyof TelcB1Scores
  label: string
  sub: string
  max: number
  step: number
  group: 'written' | 'oral'
}[] = [
  { key: 'lesen', label: 'Leseverstehen (Đọc hiểu)', sub: '20 câu · tối đa 75đ', max: 75, step: 2.5, group: 'written' },
  { key: 'sprachbausteine', label: 'Sprachbausteine (Ngữ pháp)', sub: '20 chỗ trống · tối đa 30đ', max: 30, step: 1.5, group: 'written' },
  { key: 'hoeren', label: 'Hörverstehen (Nghe hiểu)', sub: '20 câu · tối đa 75đ', max: 75, step: 2.5, group: 'written' },
  { key: 'schreiben', label: 'Schreiben (Viết thư)', sub: '1 bài viết · tối đa 45đ', max: 45, step: 1.5, group: 'written' },
  { key: 'sprechen', label: 'Sprechen (Thi Nói)', sub: '3 phần theo cặp · tối đa 75đ', max: 75, step: 2.5, group: 'oral' },
]

const DEFAULT_SCORES: TelcB1Scores = {
  lesen: 47.5,
  sprachbausteine: 18,
  hoeren: 45,
  schreiben: 27,
  sprechen: 47.5,
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min
  return Math.min(max, Math.max(min, Math.round(n * 2) / 2))
}

export function evaluateTelcB1Scores(scores: TelcB1Scores): TelcB1Result {
  const lesen = clamp(scores.lesen, 0, 75)
  const sprachbausteine = clamp(scores.sprachbausteine, 0, 30)
  const hoeren = clamp(scores.hoeren, 0, 75)
  const schreiben = clamp(scores.schreiben, 0, 45)
  const sprechen = clamp(scores.sprechen, 0, 75)

  const writtenTotal = Math.round((lesen + sprachbausteine + hoeren + schreiben) * 10) / 10
  const oralTotal = Math.round(sprechen * 10) / 10
  const grandTotal = Math.round((writtenTotal + oralTotal) * 10) / 10

  const writtenPassed = writtenTotal >= 135
  const oralPassed = oralTotal >= 45
  const passed = writtenPassed && oralPassed
  const writtenGap = writtenPassed ? 0 : Math.round((135 - writtenTotal) * 10) / 10
  const oralGap = oralPassed ? 0 : Math.round((45 - oralTotal) * 10) / 10

  let gradeLabel = 'Chưa đạt'
  if (passed) {
    if (grandTotal >= 270) gradeLabel = 'Sehr gut (Xuất sắc)'
    else if (grandTotal >= 240) gradeLabel = 'Gut (Giỏi)'
    else if (grandTotal >= 210) gradeLabel = 'Befriedigend (Khá)'
    else gradeLabel = 'Ausreichend (Đạt)'
  }

  const ratios = [
    { key: 'lesen' as const, label: 'Đọc hiểu (Lesen)', pct: Math.round((lesen / 75) * 100) },
    { key: 'sprachbausteine' as const, label: 'Ngữ pháp (Sprachbausteine)', pct: Math.round((sprachbausteine / 30) * 100) },
    { key: 'hoeren' as const, label: 'Nghe hiểu (Hören)', pct: Math.round((hoeren / 75) * 100) },
    { key: 'schreiben' as const, label: 'Viết thư (Schreiben)', pct: Math.round((schreiben / 45) * 100) },
    { key: 'sprechen' as const, label: 'Thi Nói (Sprechen)', pct: Math.round((sprechen / 75) * 100) },
  ]
  const weakestPart = ratios.reduce((min, item) => (item.pct < min.pct ? item : min), ratios[0])

  return {
    writtenTotal,
    oralTotal,
    grandTotal,
    writtenPassed,
    oralPassed,
    passed,
    writtenGap,
    oralGap,
    gradeLabel,
    weakestPart,
  }
}

export function TelcB1ScoreCalculator() {
  const [scores, setScores] = React.useState<TelcB1Scores>(DEFAULT_SCORES)
  const result = React.useMemo(() => evaluateTelcB1Scores(scores), [scores])

  const update = (key: keyof TelcB1Scores, value: number, max: number) => {
    setScores((prev) => ({ ...prev, [key]: clamp(value, 0, max) }))
  }

  return (
    <section
      aria-labelledby="telc-calc-title"
      className="mt-8 rounded-ga-xl border border-ga-border-strong bg-ga-card p-5 shadow-ga-sm sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-ga-eyebrow uppercase text-ga-muted">Công cụ ước lượng miễn phí · Không cần đăng nhập</p>
          <h3 id="telc-calc-title" className="mt-1 font-ga-display text-ga-h2 text-ga-ink">
            Tính điểm đỗ telc Deutsch B1
          </h3>
          <p className="mt-1 text-ga-small text-ga-muted">
            Kéo thanh điểm từng phần để kiểm tra bạn đã vượt ngưỡng 60% ở cả cụm Viết (135/225) và cụm Nói (45/75) chưa.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setScores(DEFAULT_SCORES)}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-ga-pill border border-ga-border bg-ga-bg px-3 text-ga-caption font-semibold text-ga-muted transition-colors hover:border-ga-ink hover:text-ga-ink"
        >
          <RotateCcw size={13} aria-hidden />
          Đặt lại
        </button>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        {/* Cột nhập điểm từng phần */}
        <div className="space-y-4 lg:col-span-3">
          {PARTS.map((p) => {
            const val = scores[p.key]
            const pct = Math.round((val / p.max) * 100)
            return (
              <div key={p.key} className="rounded-ga-md border border-ga-border bg-ga-bg p-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <label htmlFor={`telc-${p.key}`} className="text-ga-small font-semibold text-ga-ink">
                      {p.label}
                    </label>
                    <p className="text-ga-caption text-ga-muted">{p.sub}</p>
                  </div>
                  <span className="font-ga-display text-ga-h3 tabular-nums text-ga-ink">
                    {val} <span className="font-ga-ui text-ga-caption font-normal text-ga-muted">/ {p.max} ({pct}%)</span>
                  </span>
                </div>
                <input
                  id={`telc-${p.key}`}
                  type="range"
                  min={0}
                  max={p.max}
                  step={p.step}
                  value={val}
                  onChange={(e) => update(p.key, Number(e.target.value), p.max)}
                  className="mt-2.5 h-2 w-full cursor-pointer accent-ga-ink"
                />
              </div>
            )
          })}
        </div>

        {/* Cột kết quả tổng hợp & gợi ý luyện */}
        <div className="flex flex-col justify-between gap-4 rounded-ga-lg border border-ga-border-strong bg-ga-surface-2 p-5 lg:col-span-2">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-ga-eyebrow uppercase text-ga-muted">Kết quả dự kiến</span>
              <span
                className={`rounded-ga-pill px-2.5 py-0.5 text-ga-caption font-bold ${
                  result.passed ? 'bg-ga-green-soft text-ga-green' : 'bg-ga-red-soft text-ga-red'
                }`}
              >
                {result.gradeLabel}
              </span>
            </div>

            <p className="mt-3 font-ga-display text-ga-numeral-xl tabular-nums text-ga-ink">
              {result.grandTotal}
              <span className="ml-1.5 font-ga-ui text-ga-body font-normal text-ga-muted">/ 300 điểm</span>
            </p>

            <dl className="mt-4 space-y-2.5 border-t border-ga-border pt-4 text-ga-small">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ga-muted">Cụm Viết (cần ≥ 135)</dt>
                <dd className={`font-semibold tabular-nums ${result.writtenPassed ? 'text-ga-green' : 'text-ga-red'}`}>
                  {result.writtenTotal} / 225 {result.writtenPassed ? '· Đạt' : `· Thiếu ${result.writtenGap}đ`}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ga-muted">Cụm Nói (cần ≥ 45)</dt>
                <dd className={`font-semibold tabular-nums ${result.oralPassed ? 'text-ga-green' : 'text-ga-red'}`}>
                  {result.oralTotal} / 75 {result.oralPassed ? '· Đạt' : `· Thiếu ${result.oralGap}đ`}
                </dd>
              </div>
            </dl>

            <p className="mt-4 rounded-ga-md border border-ga-border bg-ga-card p-3 text-ga-caption text-ga-ink">
              <span className="font-semibold">Phần cần kéo điểm nhất:</span> {result.weakestPart.label} ({result.weakestPart.pct}%).
              {result.weakestPart.key === 'schreiben'
                ? ' Bạn có thể dán một lá thư B1 để AI chấm thử và chỉ lỗi ngay.'
                : ' Bạn có thể làm đề thi thử telc B1 đủ 4 kỹ năng trong 7 ngày dùng thử.'}
            </p>
          </div>

          <div className="space-y-2.5">
            {result.weakestPart.key === 'schreiben' ? (
              <GaBtn asChild variant="yellow" size="md" className="ga-btn-gleam w-full">
                <Link href="/free-grade/">
                  Chấm thử bài viết miễn phí <ArrowRight size={15} aria-hidden />
                </Link>
              </GaBtn>
            ) : (
              <GaBtn asChild variant="yellow" size="md" className="ga-btn-gleam w-full">
                <Link href={START_HREF}>
                  Vào thi thử telc B1 miễn phí <ArrowRight size={15} aria-hidden />
                </Link>
              </GaBtn>
            )}
            <p className="text-center text-ga-caption text-ga-muted">
              Công cụ chỉ để ước lượng tham khảo; không liên kết với telc GmbH.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
