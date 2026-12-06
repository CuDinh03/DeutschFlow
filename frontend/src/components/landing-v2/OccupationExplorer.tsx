'use client'

import * as React from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { GaBtn, GaCap } from '@/components/ui-v2'
import { PERSONA_LIST } from '@/lib/personas'
import { occupationApi } from '@/lib/occupationApi'
import {
  occupationName,
  questionLabel,
  type OccupationDetail,
  type OccupationSummary,
} from '@/lib/occupationTypes'
import { DEFAULT_PUBLIC_LOCALE, isPublicLocale, localizedHref } from '@/lib/publicLocale'
import { LayoutGroup, m } from 'framer-motion'
import { InterviewerPortrait, PersonaPortrait } from './PersonaPortrait'
import { LandingMotion } from './LandingMotion'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { QualityLabel } from './QualityLabel'
import { QuestionTranslation } from './QuestionTranslation'
import { interviewerInfo } from './interviewerInfo'
import {
  COMMON_INTRO_QUESTION,
  INTERVIEW_SAMPLES,
  fillPosition,
  type InterviewPersonaId,
} from '@/data/interviewSamples'

/**
 * Ô "Bạn làm nghề gì?" ở hero trang chủ (khối S2 + S3 của phương án landing).
 *
 * Đợt 2d (20/10/2026): đọc danh mục nghề công khai (`/api/public/occupations`, ~150 nghề) và chi tiết
 * từng nghề — câu hỏi tiêu biểu (buổi luyện thật có thể hỏi câu khác — AUX-63), nhãn Đã duyệt / AI tạo / Bộ câu hỏi chung, từ
 * chuyên môn, người phỏng vấn của nghề, và lối sang trang `/phong-van/[nghe]/`.
 *
 * Endpoint chưa có (frontend lên trước backend) hoặc lỗi mạng → giữ nguyên cách của đợt 1: vị trí
 * đọc từ `PERSONA_LIST`, câu hỏi từ `INTERVIEW_SAMPLES` (chép nguyên văn InterviewQuestionBank, có
 * test đối chiếu). Khách không bao giờ thấy ô trống.
 */

type Position = {
  id: string
  label: string
  labelDe: string
  persona: InterviewPersonaId
  personaName: string
  personaTag: string
}

const POSITIONS: Position[] = PERSONA_LIST.filter((p) => p.supportsInterview).flatMap((p) =>
  (p.interviewPositions ?? []).map((pos) => ({
    ...pos,
    persona: p.id as InterviewPersonaId,
    personaName: p.name,
    personaTag: p.tag,
  })),
)

/** Gợi ý bấm nhanh khi chạy bằng dữ liệu tĩnh: vị trí phổ biến, đều đã có bộ câu hỏi riêng. */
const POPULAR_IDS = ['line_cook', 'kellner', 'backend_dev', 'mfa', 'maschinenbediener', 'kassierer']
const DEFAULT_ID = 'line_cook'
const MAX_SUGGESTIONS = 6
/** Lò xo của nền chip (#4): tới nơi trong khoảng 250ms, không nảy quá đà. */
const CHIP_SPRING = { type: 'spring', stiffness: 500, damping: 40 } as const
/** Câu hỏi số 1 gõ trong khoảng ngân sách này (#3); câu dài thì gõ nhanh hơn. */
const TYPE_BUDGET_MS = 1600
/** Khựng một nhịp trước khi gõ, như người phỏng vấn lấy hơi. */
const TYPE_LEAD_MS = 300
/** Nhịp một ký tự, ms. */
const TYPE_STEP_MIN = 14
const TYPE_STEP_MAX = 34
/** Độ trễ giữa các phần hiện lần lượt sau khi gõ xong. */
const REVEAL_STAGGER_MS = 120

/** So khớp không phân biệt hoa thường, dấu tiếng Việt và umlaut tiếng Đức. */
function fold(s: string): string {
  // Khối dấu kết hợp U+0300–U+036F đủ cho dấu tiếng Việt và umlaut sau NFD; "đ" không tách dấu nên thay tay.
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase()
}

/** Một lựa chọn trong ô — từ danh mục nghề (remote) hoặc từ vị trí tĩnh của nhân vật. */
type Choice = { key: string; labelDe: string; label: string; hint: string }

function searchChoices(choices: Choice[], fields: (c: Choice) => string[], query: string): Choice[] {
  const q = fold(query.trim())
  if (!q) return []
  return choices.filter((c) => fields(c).some((f) => fold(f).includes(q))).slice(0, MAX_SUGGESTIONS)
}

export function OccupationExplorer({
  startHref,
  onStart,
  onSelect,
  initialCatalog = null,
  initialDetail = null,
}: {
  startHref: string
  /** Bấm nút vào phễu — trang chủ đo bằng `landing_cta_clicked`. */
  onStart: () => void
  onSelect?: (positionId: string) => void
  /** Danh mục nghề đã nạp sẵn từ SSR (`occupationServer.ts`) để loại bỏ hoàn toàn CLS. */
  initialCatalog?: OccupationSummary[] | null
  /** Chi tiết nghề đầu tiên nạp sẵn từ SSR để khung kết quả đứng yên từ khung hình đầu. */
  initialDetail?: OccupationDetail | null
}) {
  const t = useTranslations('v2.landing.explorer')
  const tl = useTranslations('v2.landing')
  const raw = useLocale()
  const locale = isPublicLocale(raw) ? raw : DEFAULT_PUBLIC_LOCALE
  const inputId = React.useId()
  const listId = React.useId()
  const [query, setQuery] = React.useState('')
  const [active, setActive] = React.useState(0)
  const [open, setOpen] = React.useState(false)

  // Danh mục nghề từ SSR hoặc backend; null = chưa có (đang tải hoặc lỗi) → chạy bằng dữ liệu tĩnh.
  const [catalog, setCatalog] = React.useState<OccupationSummary[] | null>(() =>
    initialCatalog && initialCatalog.length > 0 ? initialCatalog : null,
  )
  const [details, setDetails] = React.useState<Record<string, OccupationDetail | 'error'>>(() =>
    initialDetail ? { [initialDetail.occupation.code]: initialDetail } : {},
  )
  const lastReadyDetailRef = React.useRef<OccupationDetail | undefined>(initialDetail ?? undefined)
  React.useEffect(() => {
    if (initialCatalog && initialCatalog.length > 0) return
    let alive = true
    occupationApi.list()
      .then((list) => { if (alive && list.length) setCatalog(list) })
      .catch(() => { /* giữ dữ liệu tĩnh */ })
    return () => { alive = false }
  }, [initialCatalog])

  const remote = catalog !== null
  const choices: Choice[] = React.useMemo(() => (remote
    ? catalog!.map((o) => ({ key: o.code, labelDe: o.nameDe, label: occupationName(o, locale), hint: tl(`workplaces.${o.workplace}`) }))
    : POSITIONS.map((p) => ({ key: p.id, labelDe: p.labelDe, label: p.label, hint: p.personaTag }))),
  [remote, catalog, locale, tl])

  const [selectedKey, setSelectedKey] = React.useState<string | null>(null)
  const selectedChoice = choices.find((c) => c.key === selectedKey)
    ?? choices.find((c) => c.key === (remote ? catalog![0]?.code : DEFAULT_ID))
    ?? choices[0]

  const suggestions = React.useMemo(() => searchChoices(choices, (c) => {
    if (!remote) {
      const p = POSITIONS.find((x) => x.id === c.key)
      return [c.label, c.labelDe, p?.personaTag ?? '']
    }
    const o = catalog!.find((x) => x.code === c.key)
    return [o?.nameDe ?? '', o?.nameVi ?? '', o?.nameEn ?? '', ...(o?.aliases ?? [])]
  }, query), [choices, query, remote, catalog])

  const noMatch = query.trim().length > 0 && suggestions.length === 0
  const popular = remote
    ? choices.slice(0, MAX_SUGGESTIONS)
    : (POPULAR_IDS.map((id) => choices.find((c) => c.key === id)).filter(Boolean) as Choice[])

  // Chi tiết nghề đang chọn (chỉ khi chạy bằng danh mục backend), giữ lại theo mã để bấm qua lại không tải lại.
  const selectedCode = remote ? selectedChoice?.key : undefined
  const activeDetail = selectedCode ? details[selectedCode] : undefined
  if (activeDetail && activeDetail !== 'error') {
    lastReadyDetailRef.current = activeDetail
  }
  React.useEffect(() => {
    if (!selectedCode || details[selectedCode]) return
    let alive = true
    occupationApi.detail(selectedCode)
      .then((d) => { if (alive) setDetails((m) => ({ ...m, [selectedCode]: d })) })
      .catch(() => { if (alive) setDetails((m) => ({ ...m, [selectedCode]: 'error' })) })
    return () => { alive = false }
  }, [selectedCode, details])

  const choose = (c: Choice) => {
    setSelectedKey(c.key)
    setQuery('')
    setOpen(false)
    setActive(0)
    onSelect?.(c.key)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!suggestions.length) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive((i) => (i + 1) % suggestions.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (i - 1 + suggestions.length) % suggestions.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(suggestions[active] ?? suggestions[0])
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  const showList = open && suggestions.length > 0

  return (
    <div className="min-w-0 max-w-full rounded-ga-xl border border-ga-border-strong bg-ga-card p-5 shadow-ga-lg sm:p-7">
      <div className="mb-3 flex items-center justify-between gap-2">
        <GaCap>{t('cap')}</GaCap>
        <span aria-hidden className="df-pulse-dot inline-block h-2 w-2 rounded-ga-pill bg-ga-red" />
      </div>
      <label htmlFor={inputId} className="mb-2 block text-ga-h3 text-ga-ink">
        {t('label')}
      </label>
      <div className="relative">
        <input
          id={inputId}
          type="search"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList ? `${listId}-${active}` : undefined}
          autoComplete="off"
          value={query}
          placeholder={t('placeholder')}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(0) }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
          className="block min-h-11 w-full rounded-ga-md border border-ga-line bg-ga-bg px-4 py-3 text-ga-body-lg text-ga-ink outline-none focus-visible:ring-2 focus-visible:ring-ga-focus"
        />
        {showList && (
          <ul
            id={listId}
            role="listbox"
            className="absolute inset-x-0 top-full z-10 mt-1.5 overflow-hidden rounded-ga-md border border-ga-border-strong bg-ga-card shadow-ga-md"
          >
            {suggestions.map((c, i) => (
              <li
                key={c.key}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => { e.preventDefault(); choose(c) }}
                className={`cursor-pointer px-4 py-2.5 ${i === active ? 'bg-ga-yellow-soft' : ''}`}
              >
                <span className="block text-ga-body font-semibold text-ga-ink">{c.labelDe}</span>
                <span className="block text-ga-caption text-ga-muted">{c.label} · {c.hint}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* #4: nền đen của chip đang chọn trượt sang chip mới (`layoutId`). Hai nhóm id riêng cho bản tĩnh
          và bản backend, để lúc danh mục tải xong nền không trượt khi khách chưa bấm gì. */}
      <LandingMotion>
        <LayoutGroup id={remote ? 'occ-remote' : 'occ-static'}>
          <div className="mob-snap-rail mt-3 flex gap-2 pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0" aria-label={t('popular')}>
            {popular.map((c) => {
              const on = c.key === selectedChoice?.key
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => choose(c)}
                  aria-pressed={on}
                  className={`relative min-h-9 shrink-0 overflow-hidden rounded-ga-pill border px-3.5 py-1.5 text-ga-small font-medium transition-colors ${on ? 'border-ga-ink text-ga-bg' : 'border-ga-border bg-ga-bg text-ga-ink hover:border-ga-ink'}`}
                >
                  {on && (
                    <m.span
                      layoutId="ga-occ-chip"
                      aria-hidden
                      className="absolute -inset-px z-[1] rounded-ga-pill bg-ga-ink"
                      transition={CHIP_SPRING}
                    />
                  )}
                  <span className={on ? 'relative z-[2]' : 'relative'}>{c.labelDe}</span>
                </button>
              )
            })}
          </div>
        </LayoutGroup>
      </LandingMotion>

      <div aria-live="polite" className="mt-5 min-h-[244px] border-t border-ga-border pt-5">
        {noMatch ? (
          <div>
            <div className="mb-2 text-ga-h3 text-ga-ink">{t('noMatchTitle', { query: query.trim() })}</div>
            <p className="mb-4 text-ga-body text-ga-muted">{t('noMatchBody')}</p>
            <GaBtn asChild variant="ink" size="md" className="w-full sm:w-auto">
              <Link href={startHref} onClick={onStart}>{t('ctaGeneral')}</Link>
            </GaBtn>
          </div>
        ) : remote && selectedCode ? (
          <RemoteResult
            detail={details[selectedCode]}
            previousDetail={lastReadyDetailRef.current}
            fallbackPosition={POSITIONS[0]}
            initialCode={initialDetail?.occupation.code}
            locale={locale}
            startHref={startHref}
            onStart={onStart}
          />
        ) : selectedChoice ? (
          <StaticResult position={POSITIONS.find((p) => p.id === selectedChoice.key) ?? POSITIONS[0]} startHref={startHref} onStart={onStart} />
        ) : null}
      </div>
    </div>
  )
}

/**
 * Người phỏng vấn nói vài giây khi khách đổi sang nghề khác, như thể vừa đọc câu hỏi. Lần hiện đầu tiên
 * lúc tải trang thì im, để nhân vật chỉ phản ứng với việc khách vừa làm.
 */
function useTalkBurst(key: string | undefined, ms = 2000) {
  const calm = usePrefersReducedMotion()
  const [talking, setTalking] = React.useState(false)
  const last = React.useRef(key)
  React.useEffect(() => {
    if (!key || key === last.current) return
    const first = last.current === undefined
    last.current = key
    if (first || calm) return
    setTalking(true)
    const id = setTimeout(() => setTalking(false), ms)
    return () => clearTimeout(id)
  }, [key, ms, calm])
  return talking
}

type TypePhase = 'rest' | 'typing' | 'after'

/**
 * #3: câu hỏi số 1 được gõ ra như người phỏng vấn đang hỏi, chạy mỗi khi `runKey` (nghề) đổi.
 * `skipFirst` bỏ qua nghề có sẵn từ HTML của server (bản tĩnh), để chữ đang đọc được không biến mất
 * rồi gõ lại. `shown` = số ký tự đã gõ, `null` = hiện đủ câu (trạng thái nghỉ).
 */
function useTypewriter(text: string, runKey: string | undefined, skipFirst: boolean) {
  const calm = usePrefersReducedMotion()
  const [shown, setShown] = React.useState<number | null>(null)
  const [phase, setPhase] = React.useState<TypePhase>('rest')
  // So theo mã nghề chứ không theo "lần chạy đầu": StrictMode chạy effect hai lần ở dev.
  const initialKey = React.useRef(skipFirst ? runKey : undefined)
  React.useEffect(() => {
    if (!runKey || !text) return
    if (runKey === initialKey.current) return
    initialKey.current = undefined
    if (calm) return
    const step = Math.max(TYPE_STEP_MIN, Math.min(TYPE_STEP_MAX, TYPE_BUDGET_MS / text.length))
    let i = 0
    let id: ReturnType<typeof setTimeout>
    const tick = () => {
      i += 1
      if (i >= text.length) {
        setShown(null)
        setPhase('after')
        return
      }
      setShown(i)
      id = setTimeout(tick, text[i - 1] === ' ' ? step * 2 : step * (0.6 + Math.random() * 0.8))
    }
    setShown(0)
    setPhase('typing')
    id = setTimeout(tick, TYPE_LEAD_MS)
    return () => {
      clearTimeout(id)
      setShown(null)
      setPhase('rest')
    }
  }, [runKey, text, calm])
  return { shown, phase }
}

/** Lớp cho phần hiện sau câu đang gõ: ẩn lúc gõ (vẫn ở trong cây trợ năng), hiện lần lượt khi gõ xong. */
function revealProps(phase: TypePhase, order: number): { className: string; style?: React.CSSProperties } {
  if (phase === 'typing') return { className: 'opacity-0' }
  if (phase === 'after') return { className: 'ga-rise', style: { animationDelay: `${order * REVEAL_STAGGER_MS}ms` } }
  return { className: '' }
}

/**
 * Câu hỏi trong ngoặc kép Đức. Lúc gõ, câu đủ vẫn nằm đó (trong suốt) để giữ chiều cao và cho trình
 * đọc màn hình đọc trọn câu; phần đang gõ phủ lên trên, `aria-hidden`.
 */
function TypedQuestion({ text, shown, className }: { text: string; shown: number | null; className: string }) {
  return (
    <span lang="de" className={`relative block ${className}`}>
      <span className={shown === null ? undefined : 'opacity-0'}>„{text}“</span>
      {shown !== null && (
        <span aria-hidden className="absolute inset-0">
          „{text.slice(0, shown)}<span className="ga-type-caret" />
        </span>
      )}
    </span>
  )
}

/** Kết quả bằng dữ liệu tĩnh của đợt 1 — giữ nguyên khi chưa có danh mục backend. */
function StaticResult({ position, startHref, onStart }: { position: Position; startHref: string; onStart: () => void }) {
  const t = useTranslations('v2.landing.explorer')
  const questions = [COMMON_INTRO_QUESTION, ...INTERVIEW_SAMPLES[position.persona]].map((q) => fillPosition(q, position.labelDe))
  const burst = useTalkBurst(position.id)
  const { shown, phase } = useTypewriter(questions[0] ?? '', position.id, true)
  const talking = burst || phase === 'typing'
  return (
    <div>
      <div className="mb-4 flex items-center gap-4">
        {/* Người sẽ phỏng vấn — đúng hình vẽ trong phòng phỏng vấn của app. */}
        <PersonaPortrait id={position.persona} className="w-[72px] shrink-0 sm:w-[84px]" tint={0.24} talking={talking} />
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-baseline gap-x-2">
            <span className="text-ga-h3 text-ga-ink">{position.labelDe}</span>
            <span className="text-ga-caption text-ga-muted">{position.label}</span>
          </div>
          <div className="text-ga-caption text-ga-muted">
            {t('interviewer', { name: position.personaName, tag: position.personaTag })}
          </div>
        </div>
      </div>
      <GaCap className="mb-2">{t('questionsCap')}</GaCap>
      {/* Bố cục chốt 08/11/2026: hero chỉ hiện câu số 1; các câu sau gom thành một dòng đếm. */}
      <TypedQuestion text={questions[0] ?? ''} shown={shown} className="mb-3 font-ga-display text-ga-body-lg italic text-ga-ink" />
      <ResultFoot more={questions.length - 1} phase={phase} startHref={startHref} onStart={onStart} />
    </div>
  )
}

/** Kết quả từ chi tiết nghề công khai (đợt 2d, đã vá co sập CLS khi chờ tải chi tiết). */
function RemoteResult({
  detail,
  previousDetail,
  fallbackPosition,
  initialCode,
  locale,
  startHref,
  onStart,
}: {
  detail: OccupationDetail | 'error' | undefined
  previousDetail?: OccupationDetail
  fallbackPosition: Position
  initialCode?: string
  locale: 'vi' | 'en' | 'de'
  startHref: string
  onStart: () => void
}) {
  const t = useTranslations('v2.landing.explorer')
  const tl = useTranslations('v2.landing')
  const effective = detail && detail !== 'error' ? detail : !detail ? previousDetail : undefined
  const isPending = !detail
  const burst = useTalkBurst(effective?.occupation.code)
  // Nghề đã có sẵn trong HTML từ SSR (initialCode) thì hiện đủ câu ngay như StaticResult để CLS = 0;
  // khi người dùng đổi nghề hoặc chỉ mới tải xong ở phía client thì gõ câu hỏi số 1 như cũ.
  const skipFirst = Boolean(initialCode && effective?.occupation.code === initialCode)
  const { shown, phase } = useTypewriter(effective?.sampleQuestions[0]?.questionDe ?? '', effective?.occupation.code, skipFirst)
  const talking = burst || phase === 'typing'
  if (detail === 'error') {
    return (
      <GaBtn asChild variant="ink" size="md" className="w-full sm:w-auto">
        <Link href={startHref} onClick={onStart}>{t('ctaGeneral')}</Link>
      </GaBtn>
    )
  }
  if (!effective) {
    return (
      <div className="opacity-70 transition-opacity">
        <span className="sr-only">{t('loading')}</span>
        <StaticResult position={fallbackPosition} startHref={startHref} onStart={onStart} />
      </div>
    )
  }
  const o = effective.occupation
  const who = interviewerInfo(effective.personaCode)
  const first = effective.sampleQuestions[0]
  const kind = first ? questionLabel(first.source, o.questionSet) : null
  return (
    <div className={isPending ? 'opacity-65 transition-opacity' : undefined}>
      {isPending && <span className="sr-only">{t('loading')}</span>}
      <div className="mb-4 flex items-center gap-4">
        <InterviewerPortrait personaCode={effective.personaCode} className="w-[72px] shrink-0 sm:w-[84px]" tint={0.24} talking={talking} />
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-baseline gap-x-2">
            <span className="text-ga-h3 text-ga-ink">{o.nameDe}</span>
            {locale !== 'de' && <span className="text-ga-caption text-ga-muted">{occupationName(o, locale)}</span>}
          </div>
          {who && (
            <div className="text-ga-caption text-ga-muted">
              {who.kind === 'workplace'
                ? t('interviewerWorkplace', { name: who.name, role: tl(`interviewerRoles.${who.roleKey}`) })
                : t('interviewer', { name: who.name, tag: who.tag })}
            </div>
          )}
        </div>
      </div>
      <GaCap className="mb-2">{t('questionsCap')}</GaCap>
      {/* Bố cục chốt 08/11/2026: hero chỉ hiện câu số 1 (kèm bản dịch và nhãn chất lượng); câu sau gom
          thành một dòng đếm; từ chuyên môn và ghi chú nguồn để ở trang nghề. */}
      {first && (
        <div className="mb-3">
          <TypedQuestion text={first.questionDe} shown={shown} className="font-ga-display text-ga-body-lg italic text-ga-ink" />
          <div className={revealProps(phase, 0).className} style={revealProps(phase, 0).style}>
            <QuestionTranslation q={first} locale={locale} className="mt-1 text-ga-small" />
            {kind && <div className="mt-2"><QualityLabel kind={kind} text={t(`labels.${kind}`)} /></div>}
          </div>
        </div>
      )}
      <ResultFoot
        more={effective.sampleQuestions.length - 1}
        phase={phase}
        startHref={startHref}
        onStart={onStart}
        pageHref={localizedHref(locale, `/phong-van/${o.code}`)}
      />
    </div>
  )
}

/** Chân khung kết quả: "+ N câu nữa", nút vào buổi thử, và (bản backend) lối sang trang nghề. */
function ResultFoot({
  more,
  phase,
  startHref,
  onStart,
  pageHref,
}: {
  more: number
  phase: TypePhase
  startHref: string
  onStart: () => void
  pageHref?: string
}) {
  const t = useTranslations('v2.landing.explorer')
  const rv = revealProps(phase, 1)
  return (
    <div className="border-t border-ga-border pt-4">
      {more > 0 && (
        <p className={`mb-3 text-ga-small text-ga-muted ${rv.className}`} style={rv.style}>
          {t('moreQuestions', { count: more })}
        </p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <GaBtn asChild variant="ink" size="md" className="w-full sm:w-auto">
          <Link href={startHref} onClick={onStart}>{t('cta')}</Link>
        </GaBtn>
        {pageHref && (
          <Link
            href={pageHref}
            className="inline-flex min-h-11 items-center border-b-2 border-ga-yellow text-ga-body font-semibold text-ga-ink"
          >
            {t('viewPage')}
          </Link>
        )}
      </div>
    </div>
  )
}
