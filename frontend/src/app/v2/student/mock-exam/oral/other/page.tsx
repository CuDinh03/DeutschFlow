'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { GraduationCap, Mic, ArrowLeft, ChevronRight, Clock, Users, Target } from 'lucide-react'
import { examSpeakingApi } from '@/lib/examSpeakingApi'
import { apiMessage } from '@/lib/api'
import { ORAL_DEFAULT_RETURN, ORAL_OPEN_LEVELS, ORAL_OTHER, ORAL_WEAKNESS, oralEntryHref, oralSessionHref } from '@/lib/exam/oralRoutes'
import type { BlueprintSummary, ExamProvider, ExamResultView } from '@/types/exam-speaking'
import { GaPageHdr, GaCard, GaCap, GaBtn, GaGlyph, TkSeg, TkBadge, LoadingState, ErrorBanner } from '@/components/ui-v2'

// Đợt 1 A1, Đợt 2 A2, Đợt 3 B1, Đợt 4 B2 (ngân hàng đề V277–V279 + V281). MVP A1–B2 đã mở trọn.
// C1 nằm ngoài MVP (Đợt 6) — liệt kê để người học thấy lộ trình, nhưng khoá lại vì chưa có blueprint.
const OPEN_LEVELS = new Set(ORAL_OPEN_LEVELS)
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'] as const

/**
 * Kỳ thi khác (khu Luyện thi, Đợt 2 phòng thi nói): chọn hệ (Goethe/telc) × cấp × chế độ (drill từng
 * Teil / mock trọn gói) mà không đổi lịch ôn. Bấm thi/luyện đi qua lối vào `/mock-exam/oral` (Kiểm tra
 * micro trước thi thử) rồi mới tạo phiên.
 */
export default function V2ExamSpeakingCatalogPage() {
  const t = useTranslations('v2.student.examSpeaking.catalog')
  const router = useRouter()
  const [provider, setProvider] = useState<ExamProvider>('GOETHE')
  const [level, setLevel] = useState<string>('A1')
  const [blueprints, setBlueprints] = useState<BlueprintSummary[]>([])
  const [results, setResults] = useState<ExamResultView[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState<string | null>(null)
  // Mặc định prep rút gọn 5′ (mục 4b kế hoạch); "chuẩn thi thật" = đúng Vorbereitungszeit của blueprint.
  const [prepMode, setPrepMode] = useState<'SHORT' | 'FULL'>('SHORT')

  // LT3: lộ trình thi dẫn vào đây kèm ?provider=TELC&level=B1 để khỏi phải chọn lại hệ và cấp.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const wantedProvider = params.get('provider')
    const wantedLevel = params.get('level')
    if (wantedProvider === 'TELC' || wantedProvider === 'GOETHE') setProvider(wantedProvider)
    if (wantedLevel && OPEN_LEVELS.has(wantedLevel)) setLevel(wantedLevel)
  }, [])

  useEffect(() => {
    let alive = true
    setLoading(true)
    Promise.all([examSpeakingApi.listBlueprints(), examSpeakingApi.listResults().catch(() => ({ data: [] as ExamResultView[] }))])
      .then(([b, r]) => {
        if (!alive) return
        setBlueprints(b.data)
        setResults(r.data)
      })
      .catch((e) => alive && setError(apiMessage(e)))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [])

  const blueprint = useMemo(
    () => blueprints.find((b) => b.provider === provider && b.level === level) ?? null,
    [blueprints, provider, level],
  )
  const open = OPEN_LEVELS.has(level)

  const start = (mode: 'DRILL' | 'MOCK', teil?: number) => {
    setStarting(`${mode}-${teil ?? 'all'}`)
    router.push(oralEntryHref({ provider, level, mode, teil, prepMode: blueprint?.prepSec ? prepMode : null, ret: ORAL_OTHER }))
  }

  return (
    <div className="flex min-h-full flex-col">
      <GaPageHdr
        accent
        title={t('title')}
        subtitle={`${t('subtitle')} · ${t('betaDesc')}`}
        right={
          <a href={ORAL_DEFAULT_RETURN} className="ga-ui inline-flex min-h-[40px] items-center gap-1.5 rounded-ga-pill border border-ga-line bg-ga-card px-4 py-2.5 text-ga-small font-semibold text-ga-ink hover:bg-ga-surface lg:min-h-0">
            <ArrowLeft size={14} aria-hidden /> {t('back')}
          </a>
        }
      />
      <div className="flex-1 px-4 py-6 sm:px-6 lg:px-10">
        {error && (
          <div className="mb-5">
            <ErrorBanner message={error} onRetry={() => setError(null)} retryLabel={t('dismiss')} />
          </div>
        )}

        <div className="mb-5 flex flex-wrap items-center gap-3">
          <TkSeg
            aria-label={t('providerLabel')}
            value={provider}
            onValueChange={(v) => setProvider(v)}
            options={[
              { value: 'GOETHE', label: 'Goethe' },
              { value: 'TELC', label: 'telc' },
            ]}
          />
          <div className="flex gap-1.5" role="group" aria-label={t('levelLabel')}>
            {LEVELS.map((lv) => (
              <button
                key={lv}
                type="button"
                onClick={() => setLevel(lv)}
                aria-pressed={level === lv}
                className={`ga-ui min-h-[40px] rounded-ga-pill border px-4 text-ga-small font-semibold transition-colors lg:min-h-[36px] ${
                  level === lv ? 'border-ga-ink bg-ga-ink text-ga-bg shadow-ga-sm' : 'border-ga-line bg-ga-card text-ga-ink hover:bg-ga-surface'
                }`}
                data-testid={`level-${lv}`}
              >
                {lv}
                {!OPEN_LEVELS.has(lv) && <span className="ml-1 text-ga-caption font-normal opacity-70">{t('soon')}</span>}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <LoadingState label={t('loading')} />
        ) : !blueprint ? (
          <ErrorBanner message={t('noBlueprint')} />
        ) : (
          <>
            <div className="mb-[22px] flex flex-col items-start gap-4 rounded-ga-lg bg-ga-ink p-5 text-ga-bg shadow-ga-md md:flex-row md:items-center md:justify-between lg:p-7">
              <div className="min-w-0">
                <GaCap className="mb-2 block text-ga-subtle">{t('mockCap')} · <span data-testid="catalog-beta">{t('beta')}</span></GaCap>
                <p className="font-ga-display text-ga-h2 lg:text-ga-h1">{blueprint.title}</p>
                <p className="ga-ui mt-1.5 flex flex-wrap gap-x-4 text-ga-small text-ga-subtle">
                  <span className="inline-flex items-center gap-1"><Clock size={13} aria-hidden /> {t('duration', { min: Math.round(blueprint.parts.reduce((s, p) => s + p.durationSec, 0) / 60) })}</span>
                  {blueprint.prepSec > 0 && <span>{t('prep', { min: Math.round(blueprint.prepSec / 60) })}</span>}
                  <span className="inline-flex items-center gap-1"><Users size={13} aria-hidden /> {t('partnerAi')}</span>
                  <span>{t('scale', { scale: blueprint.rubricScale === 'VHN' ? t('scaleVhn') : blueprint.rubricScale.replace('_', '–'), max: blueprint.maxTotal })}</span>
                </p>
                <p className="ga-ui mt-2 text-ga-caption text-ga-subtle">{t('mockDesc')}</p>
                {blueprint.prepSec > 0 && (
                  <div className="mt-3 flex items-center gap-2" role="group" aria-label={t('prepModeLabel')}>
                    <span className="ga-ui text-ga-caption text-ga-subtle">{t('prepModeLabel')}:</span>
                    <TkSeg
                      aria-label={t('prepModeLabel')}
                      value={prepMode}
                      onValueChange={(v) => setPrepMode(v)}
                      options={[
                        { value: 'SHORT', label: t('prepShort') },
                        { value: 'FULL', label: t('prepFull', { min: Math.round(blueprint.prepSec / 60) }) },
                      ]}
                    />
                  </div>
                )}
              </div>
              <GaBtn variant="yellow" size="lg" onClick={() => start('MOCK')} disabled={!open || starting !== null} data-testid="start-mock">
                <Mic size={16} aria-hidden className="mr-2" /> {starting === 'MOCK-all' ? t('starting') : t('startMock')}
              </GaBtn>
            </div>

            <GaCap className="mb-3 block">{t('drillCap')}</GaCap>
            <div className="grid grid-cols-1 gap-[18px] md:grid-cols-3">
              {blueprint.parts.map((p) => (
                <GaCard key={p.teilNo} className="flex h-full flex-col p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="grid h-10 w-10 place-items-center rounded-ga-sm bg-ga-yellow-soft font-ga-display text-ga-h2 text-ga-ink">{p.teilNo}</span>
                    <TkBadge tone="neutral">{Math.round(p.durationSec / 60)}′</TkBadge>
                  </div>
                  <p className="font-ga-display text-ga-h2 text-ga-ink">{p.title}</p>
                  <p className="ga-ui mt-1 flex-1 text-ga-small text-ga-muted">{t(`archetype.${p.archetype}`)}</p>
                  <GaBtn variant="ghost" size="md" className="mt-4 justify-between" onClick={() => start('DRILL', p.teilNo)} disabled={!open || starting !== null} data-testid={`start-drill-${p.teilNo}`}>
                    {starting === `DRILL-${p.teilNo}` ? t('starting') : t('startDrill')} <ChevronRight size={14} aria-hidden />
                  </GaBtn>
                </GaCard>
              ))}
            </div>

            {!open && <p className="ga-ui mt-4 text-ga-small text-ga-muted">{t('levelSoon', { level })}</p>}

            {/* Đợt 5a: lối vào màn Ôn yếu điểm (chế độ 3 — kế hoạch 2.1) */}
            <a
              href={ORAL_WEAKNESS}
              data-testid="weakness-link"
              className="mt-[22px] flex items-center justify-between gap-3 rounded-ga-md border border-ga-line bg-ga-card p-5 shadow-ga-sm transition-shadow hover:bg-ga-surface hover:shadow-ga-md"
            >
              <span className="flex min-w-0 items-center gap-3">
                <GaGlyph icon={Target} size="md" tone="navy" />
                <span className="min-w-0">
                  <span className="ga-ui block text-ga-body font-semibold text-ga-ink">{t('weaknessTitle')}</span>
                  <span className="ga-ui block text-ga-small text-ga-muted">{t('weaknessDesc')}</span>
                </span>
              </span>
              <ChevronRight size={16} aria-hidden className="shrink-0 text-ga-muted" />
            </a>
          </>
        )}

        {results.length > 0 && (
          <section className="mt-8">
            <GaCap className="mb-3 block">{t('recentCap')}</GaCap>
            <ul className="divide-y divide-ga-line overflow-hidden rounded-ga-md border border-ga-line bg-ga-card shadow-ga-sm">
              {results.map((r) => (
                <li key={r.sessionId}>
                  <a href={oralSessionHref(r.sessionId, ORAL_OTHER)} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-ga-surface">
                    <span className="ga-ui flex min-w-0 items-center gap-2 text-ga-body text-ga-ink">
                      <GaGlyph icon={GraduationCap} size="sm" tone="plain" />
                      {r.provider === 'GOETHE' ? 'Goethe' : 'telc'} {r.level} · {new Date(r.createdAt).toLocaleDateString()}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="ga-ui text-ga-body font-semibold tabular-nums text-ga-ink">{r.total ?? '–'} / {r.max ?? '–'}</span>
                      {r.borderline ? (
                        <TkBadge tone="yellow">{t('borderline')}</TkBadge>
                      ) : (
                        <>
                          {r.passed === true && <TkBadge tone="green">{t('passed')}</TkBadge>}
                          {r.passed === false && <TkBadge tone="red">{t('failed')}</TkBadge>}
                        </>
                      )}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="ga-ui mt-8 text-ga-caption text-ga-muted">{t('disclaimer')}</p>
      </div>
    </div>
  )
}
