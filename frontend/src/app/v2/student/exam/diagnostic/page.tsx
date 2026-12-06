'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { ArrowRight, BookOpen, CalendarDays, CircleAlert, Headphones, Mic, PenLine, Puzzle, RotateCcw, Route, type LucideIcon } from 'lucide-react'
import { apiMessage } from '@/lib/api'
import { checkPracticeTeil, getPracticeOverview, gradePracticeWriting, WRITING_KEY, type PracticeOverview } from '@/lib/telcPracticeApi'
import { examDiagnosticApi, ORAL_PART, type DiagnosticView } from '@/lib/examDiagnosticApi'
import { examPlanApi, localIsoDate, type ExamPlan } from '@/lib/examPlanApi'
import { cn } from '@/lib/utils'
import { ConfirmDialog, ErrorBanner, LoadingState } from '@/components/ui-v2'
import { PracticeShell } from '@/components/exam/practice/PracticeShell'
import { usePracticeDraft } from '@/components/exam/practice/usePracticeDraft'
import { ObjectiveTeilView } from '@/components/exam/practice/ObjectiveTeilView'
import { usePassageMarks, type MarksSource } from '@/components/exam/marks/usePassageMarks'
import { MARK_SECTIONS, marksSupported, marksTexts } from '@/components/exam/marks/marksBlocks'
import { HoerenTeilView } from '@/components/exam/practice/HoerenTeilView'
import { WritingTeilView } from '@/components/exam/practice/WritingTeilView'
import { FormTeilView } from '@/components/exam/practice/FormTeilView'
import { displayedPoints, findTeil, kindOf, wordCount, type PracticeTeilData } from '@/components/exam/practice/practiceModel'
import { SPLIT_MIN_WIDTH, useWide } from '@/components/exam/practice/useWide'
import { Bar, Glyph, STATUS_TEXT_CLASS } from '@/components/exam/today/visual'
import { oralHref, statusOf } from '@/components/exam/today/todayModel'

const HUB = '/v2/student/exam'
const MINUTES = [20, 30, 45, 60]
/**
 * Đủ mọi Teil như đề thật: phần viết telc B1 150' (Leseverstehen + Sprachbausteine 90', Hörverstehen
 * khoảng 30', Schreiben 30' — cùng con số với "Phần viết" ở màn trước khi thi thử) + thi nói khoảng 20'.
 */
const WRITTEN_MINUTES = 150
const ORAL_MINUTES = 20
const ABOUT_MINUTES = WRITTEN_MINUTES + ORAL_MINUTES
/** Hàng nhãn ở màn khai thông tin: phần thi + các Teil của nó trong bài chẩn đoán. */
const FORM_PARTS: [string, string | null][] = [
  ['LESEN', '1–3'],
  ['SPRACHBAUSTEINE', '1–2'],
  ['HOEREN', '1–3'],
  ['SCHREIBEN', null],
  ['SPRECHEN', '1–3'],
]
/** Số lần nghe của đề thật telc B1 theo Teil — chỉ dùng khi đề không khai `max_plays`. */
const EXAM_PLAYS: Record<number, number> = { 1: 1, 2: 2, 3: 2 }
const PART_ICON: Record<string, LucideIcon> = { LESEN: BookOpen, SPRACHBAUSTEINE: Puzzle, HOEREN: Headphones, SCHREIBEN: PenLine, SPRECHEN: Mic }
const sectionOf = (part: string) => (part.includes('-') ? part.slice(0, part.lastIndexOf('-')) : part)
const teilNoOf = (part: string) => (part.includes('-') ? Number(part.slice(part.lastIndexOf('-') + 1)) || 1 : 1)

/**
 * Bài chẩn đoán nghe như thi thật: Teil 1 một lần, Teil 2 và 3 hai lần. Đề đã khai `max_plays` thì giữ
 * nguyên object (màn Nghe chạy lại nghi thức khi object Teil đổi); đề thiếu thì bù theo đề thật thay vì
 * để nghe không giới hạn.
 */
function withExamPlays(teil: PracticeTeilData, teilNo: number): PracticeTeilData {
  if (teil.max_plays && teil.max_plays > 0) return teil
  return { ...teil, max_plays: EXAM_PLAYS[teil.teil ?? teilNo] ?? 2 }
}

/**
 * Bài chẩn đoán — `/v2/student/exam/diagnostic` (đợt (f) làm mới Luyện thi, 07/11/2026).
 * Khai thông tin (kỳ thi, ngày thi, phút mỗi ngày) → đủ mọi Teil như đề thật, theo thứ tự thi thật
 * (owner chốt 13/11/2026): Lesen 1–3 → Sprachbausteine 1–2 → Hören 1–3 (chấm theo đáp án) → Schreiben
 * (AI chấm) → Sprechen (thi thử phần nói) → bản đồ kỹ năng + "Lịch ôn đã sẵn sàng". Rời giữa chừng thì
 * lần sau vào thẳng phần đang dở. Màn này là bước làm quen đầu tiên, không có hướng dẫn chồng lên.
 *
 * Lượt bắt đầu từ bản ngắn (chỉ Teil 1 mỗi phần): tiến độ đọc từ tiến độ luyện của đề đã chọn, nên Teil đã
 * chấm và nháp đang viết vẫn còn; người học làm tiếp Teil đầu tiên chưa xong theo thứ tự mới.
 */
export default function DiagnosticPage() {
  const t = useTranslations('v2.student.diagnostic')
  const [view, setView] = React.useState<DiagnosticView | null>(null)
  const [overview, setOverview] = React.useState<PracticeOverview | null>(null)
  const [retake, setRetake] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const loadOverview = React.useCallback((v: DiagnosticView) => {
    if (v.status === 'IN_PROGRESS' && v.examId) {
      getPracticeOverview(v.examId)
        .then(setOverview)
        .catch((e) => setError(apiMessage(e)))
    }
  }, [])

  React.useEffect(() => {
    examDiagnosticApi
      .get()
      .then((v) => {
        setView(v)
        loadOverview(v)
      })
      .catch((e) => setError(apiMessage(e) || 'error'))
  }, [loadOverview])

  if (error && !view) return <div className="mx-auto max-w-[540px] p-6"><ErrorBanner message={error} /></div>
  if (!view) return <div className="p-6"><LoadingState label={t('loading')} /></div>

  if (view.status === 'NONE' || retake) {
    return (
      <DiagnosticForm
        onStarted={(v) => {
          setRetake(false)
          setOverview(null)
          setView(v)
          loadOverview(v)
        }}
      />
    )
  }
  if (view.status === 'IN_PROGRESS') {
    if (!overview) {
      return <div className="p-6">{error ? <ErrorBanner message={error} /> : <LoadingState label={t('loading')} />}</div>
    }
    return <DiagnosticRun view={view} overview={overview} onOverview={setOverview} onView={setView} />
  }
  return <DiagnosticResult view={view} onRetake={() => setRetake(true)} />
}

// ─── khai thông tin ──────────────────────────────────────────────────────────

function DiagnosticForm({ onStarted }: { onStarted: (v: DiagnosticView) => void }) {
  const t = useTranslations('v2.student.diagnostic')
  const [date, setDate] = React.useState('')
  const [minutes, setMinutes] = React.useState(30)
  const [busy, setBusy] = React.useState(false)
  const [err, setErr] = React.useState<string | null>(null)
  const dateRef = React.useRef<HTMLInputElement>(null)
  const today = localIsoDate()
  const days = date ? Math.round((new Date(`${date}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) / 864e5) : null
  const bad = days != null && days <= 0

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!date || bad) {
      dateRef.current?.focus()
      return
    }
    setBusy(true)
    setErr(null)
    try {
      onStarted(await examDiagnosticApi.start(date, minutes))
    } catch (x) {
      setErr(apiMessage(x) || t('startError'))
    } finally {
      setBusy(false)
    }
  }

  const label = 'ga-ui mb-1.5 block text-ga-small font-semibold text-ga-ink'
  const control =
    'ga-ui min-h-11 w-full rounded-ga-sm border-[1.5px] bg-ga-card px-3.5 text-ga-body text-ga-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus'

  return (
    <div className="mx-auto w-full max-w-[560px] px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-6 rounded-ga-lg border border-ga-line bg-ga-card p-6 shadow-ga-md sm:p-8">
        <Glyph icon={Route} size="lg" tone="yellow" />
        <div>
          <h1 className="font-ga-display text-ga-h1 text-ga-ink">{t('formTitle', { n: ABOUT_MINUTES })}</h1>
          <p className="ga-ui mt-2 text-ga-body text-ga-muted">{t('formLead')}</p>
        </div>
        <ul className="ga-ui flex flex-wrap gap-2" aria-label={t('partsLabel')}>
          {FORM_PARTS.map(([p, range]) => {
            const Icon = PART_ICON[p]
            return (
              <li key={p} lang="de" className="inline-flex items-center gap-1.5 rounded-ga-pill border border-ga-line bg-ga-surface-2/70 px-3 py-1 text-ga-small text-ga-ink">
                <Icon size={14} className="text-ga-navy" aria-hidden /> {range ? t('partRange', { part: t(`part.${p}`), range }) : t(`part.${p}`)}
              </li>
            )
          })}
        </ul>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <div>
            <span className={label}>{t('examLabel')}</span>
            <p className="ga-ui min-h-11 rounded-ga-sm border border-ga-line bg-ga-surface-2 px-3.5 py-2.5 text-ga-body font-medium text-ga-ink">telc Deutsch B1</p>
            <p className="ga-ui mt-1 text-ga-small text-ga-muted">{t('examHint')}</p>
          </div>
          <div>
            <label htmlFor="diag-date" className={label}>{t('dateLabel')}</label>
            <input
              ref={dateRef}
              id="diag-date"
              type="date"
              min={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              aria-invalid={bad || undefined}
              aria-describedby="diag-date-note"
              className={cn(control, bad ? 'border-ga-red' : 'border-ga-line-strong')}
            />
            <p id="diag-date-note" className={cn('ga-ui mt-1 flex items-center gap-1.5 text-ga-small', bad ? 'text-ga-red' : 'text-ga-muted')} aria-live="polite">
              {bad ? (
                <>
                  <CircleAlert size={14} aria-hidden /> {t('dateBad')}
                </>
              ) : days != null ? (
                t('daysLeft', { n: days })
              ) : (
                t('dateEmpty')
              )}
            </p>
          </div>
          <div>
            <label htmlFor="diag-min" className={label}>{t('minutesLabel')}</label>
            <select id="diag-min" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className={cn(control, 'border-ga-line-strong')}>
              {MINUTES.map((m) => (
                <option key={m} value={m}>{t('minutes', { n: m })}</option>
              ))}
            </select>
          </div>
          {err && <ErrorBanner message={err} />}
          <div className="flex flex-wrap items-center gap-4 pt-1">
            <button
              type="submit"
              disabled={busy}
              className="ga-btn-gleam group ga-ui inline-flex min-h-12 items-center gap-2 rounded-ga-pill bg-ga-ink px-6 text-ga-body font-semibold text-ga-card shadow-ga-sm transition-[transform,filter] duration-150 hover:-translate-y-0.5 hover:brightness-110 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus focus-visible:ring-offset-2 disabled:opacity-50"
            >
              {t('start')} <ArrowRight size={17} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
            </button>
            <Link href={HUB} className="ga-ui text-ga-small font-semibold text-ga-navy underline decoration-1 underline-offset-[3px]">
              {t('skip')}
            </Link>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── đang làm ────────────────────────────────────────────────────────────────

function DiagnosticRun({
  view,
  overview,
  onOverview,
  onView,
}: {
  view: DiagnosticView
  overview: PracticeOverview
  onOverview: (o: PracticeOverview) => void
  onView: (v: DiagnosticView) => void
}) {
  const t = useTranslations('v2.student.diagnostic')
  const tp = useTranslations('v2.student.practice')
  const wide = useWide(SPLIT_MIN_WIDTH)
  // Teil mà đề đã chọn không có (lượt cũ chọn đề khi bài chỉ cần Teil 1) thì bỏ qua — server chốt theo cùng luật.
  const parts = React.useMemo(
    () => [...view.teile.filter((key) => overview.teile.some((x) => x.key === key)), ORAL_PART],
    [view.teile, overview.teile],
  )
  /** Phần liền nhau cùng một phần thi gom thành một nhóm trên thanh tiến độ. */
  const groups = React.useMemo(() => {
    const out: { section: string; parts: string[] }[] = []
    for (const p of parts) {
      const last = out[out.length - 1]
      if (last && last.section === sectionOf(p)) last.parts.push(p)
      else out.push({ section: sectionOf(p), parts: [p] })
    }
    return out
  }, [parts])
  const done = (part: string) => (part === ORAL_PART ? view.oral != null : !!overview.teile.find((x) => x.key === part)?.progress?.checked)
  const idx = parts.findIndex((p) => !done(p))
  const part = idx >= 0 ? parts[idx] : null
  const [answers, setAnswers] = React.useState<Record<string, string>>({})
  const [text, setText] = React.useState('')
  const [ticks, setTicks] = React.useState<Record<string, boolean>>({})
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const startedAt = React.useRef(Date.now())
  const textareaRef = React.useRef<HTMLTextAreaElement>(null)
  const router = useRouter()
  const [exitOpen, setExitOpen] = React.useState(false)
  const [leaving, setLeaving] = React.useState(false)
  const [exitFailed, setExitFailed] = React.useState(false)

  const elapsed = () => Math.round((Date.now() - startedAt.current) / 1000)

  // Nháp của phần đang làm (07/11/2026): trước đây chỉ nằm trong bộ nhớ, rời màn là mất cả bài.
  const teilKey = part && part !== ORAL_PART ? part : null
  const draftPayload = React.useMemo<Record<string, string>>(() => (part === WRITING_KEY ? { text } : answers), [part, text, answers])
  const touched = part === WRITING_KEY ? text.trim() !== '' : Object.keys(answers).length > 0
  const saved = teilKey ? overview.teile.find((x) => x.key === teilKey)?.progress ?? null : null
  const draft = usePracticeDraft({
    examId: overview.examId,
    teilKey,
    payload: draftPayload,
    elapsed,
    enabled: teilKey != null,
    hasWork: touched || saved != null,
  })

  // Sang phần mới (hoặc mở lại bài): nạp nháp đã lưu của phần đó, đồng hồ chạy tiếp từ thời gian đã làm.
  React.useEffect(() => {
    const p = teilKey ? overview.teile.find((x) => x.key === teilKey)?.progress : null
    const open = p && !p.checked ? p : null
    setAnswers(open && teilKey !== WRITING_KEY ? { ...open.answers } : {})
    if (teilKey === WRITING_KEY) setText(open?.answers?.text ?? '')
    setError(null)
    startedAt.current = Date.now() - (open?.elapsedSeconds ?? 0) * 1000
    draft.reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [part])

  // Làm xong mọi phần ⇒ chốt kết quả.
  React.useEffect(() => {
    if (part !== null || busy) return
    setBusy(true)
    examDiagnosticApi
      .finish()
      .then(onView)
      .catch((e) => setError(apiMessage(e)))
      .finally(() => setBusy(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [part])

  const markDirty = draft.markDirty
  const onAnswer = React.useCallback((id: string, value: string | null) => {
    markDirty()
    setAnswers((prev) => {
      const next = { ...prev }
      if (value == null) delete next[id]
      else next[id] = value
      return next
    })
  }, [markDirty])
  const onText = (v: string) => {
    markDirty()
    setText(v)
  }

  const saveAndLeave = async () => {
    setLeaving(true)
    setExitFailed(false)
    const ok = await draft.flush()
    setLeaving(false)
    if (!ok) {
      setExitFailed(true)
      setExitOpen(true)
      return
    }
    setExitOpen(false)
    router.push(HUB)
  }
  const requestExit = () => {
    if (teilKey && touched) {
      setExitFailed(false)
      setExitOpen(true)
    } else router.push(HUB)
  }

  // Nộp một phần là chấm luôn và KHÔNG làm lại được trong bài chẩn đoán. Còn câu bỏ trống thì hỏi lại trước
  // (13/11/2026: bấm "Phần tiếp" liên tiếp để xem trước các phần đã chấm 0 điểm bảy phần của một tài khoản thử).
  const [submitOpen, setSubmitOpen] = React.useState(false)
  const unanswered = React.useMemo(() => {
    if (!part || part === ORAL_PART || part === WRITING_KEY) return 0
    const items = findTeil(overview.sectionsJson, part)?.items ?? []
    return items.filter((it) => !(answers[it.id] ?? '').trim()).length
  }, [part, overview.sectionsJson, answers])
  const requestNext = () => {
    if (unanswered > 0) setSubmitOpen(true)
    else void next()
  }

  const next = async () => {
    if (!part) return
    setSubmitOpen(false)
    setBusy(true)
    setError(null)
    try {
      if (part === ORAL_PART) {
        const v = await examDiagnosticApi.get()
        onView(v)
        if (!v.oral) setError(t('oralNotYet'))
      } else if (part === WRITING_KEY) {
        const evaluation = await gradePracticeWriting(overview.examId, text, elapsed())
        if (evaluation.status !== 'AI_EVALUATED') setError(t('writingPending'))
        onOverview(await getPracticeOverview(overview.examId))
      } else {
        const progress = await checkPracticeTeil(overview.examId, part, answers, elapsed())
        onOverview({ ...overview, teile: overview.teile.map((x) => (x.key === part ? { ...x, progress } : x)) })
      }
    } catch (e) {
      setError(apiMessage(e))
    } finally {
      setBusy(false)
    }
  }

  // Bút đánh dấu (đợt 3, 10/11/2026) — như thi thử: chỉ màu, gạch chân, gạch bỏ (owner chốt 09/11/2026).
  // Bài chẩn đoán chấm qua đường luyện đề ⇒ đánh dấu lưu cùng chỗ với luyện Teil của đề đó.
  const markData = React.useMemo(() => {
    if (!teilKey || teilKey === WRITING_KEY) return null
    const data = findTeil(overview.sectionsJson, teilKey)
    return data && sectionOf(teilKey) === 'HOEREN' ? withExamPlays(data, teilNoOf(teilKey)) : data
  }, [overview.sectionsJson, teilKey])
  const markSource = React.useMemo<MarksSource | null>(
    () =>
      teilKey && markData && MARK_SECTIONS.includes(sectionOf(teilKey)) && marksSupported(markData, kindOf(markData, teilKey))
        ? { kind: 'practice', examId: overview.examId, teilKey }
        : null,
    [teilKey, markData, overview.examId],
  )
  const markTexts = React.useMemo(() => (markData ? marksTexts(markData) : {}), [markData])
  const marks = usePassageMarks({ source: markSource, texts: markTexts })

  const section = part ? sectionOf(part) : 'LESEN'
  // Phần thi có nhiều Teil trong bài (Lesen, Sprachbausteine, Hören) ghi rõ Teil đang làm.
  const multiTeil = groups.some((g) => g.section === section && g.parts.length > 1)
  const partName = part && multiTeil ? t('partTeil', { part: t(`part.${section}`), n: teilNoOf(part) }) : t(`part.${section}`)
  let body: React.ReactNode
  if (!part) {
    body = <div className="p-6">{error ? <ErrorBanner message={error} /> : <LoadingState label={t('finishing')} />}</div>
  } else if (part === ORAL_PART) {
    body = <OralCard />
  } else {
    // Dùng bản đã memo (markData): parse lại đề ở mỗi lần render tạo object Teil mới, làm màn Nghe chạy lại hướng dẫn.
    const data = part === WRITING_KEY ? findTeil(overview.sectionsJson, part) : markData
    const kind = kindOf(data, part)
    if (!data || kind === 'unknown') {
      body = <div className="p-6"><ErrorBanner message={tp('teilMissing')} /></div>
    } else if (kind === 'writing') {
      body = (
        <WritingTeilView
          key={part}
          teil={data}
          points={displayedPoints(data.writing_points, data.shuffle_points)}
          text={text}
          onText={onText}
          ticks={ticks}
          onTick={(label, on) => setTicks((prev) => ({ ...prev, [label]: on }))}
          wide={wide}
          tips={null}
          textareaRef={textareaRef}
        />
      )
    } else if (kind === 'form') {
      body = <FormTeilView key={part} teil={data} answers={answers} onAnswer={onAnswer} wide={wide} />
    } else if (section === 'HOEREN') {
      body = <HoerenTeilView key={part} teil={data} answers={answers} onAnswer={onAnswer} result={null} wide={wide} tips={null} />
    } else {
      body = (
        <ObjectiveTeilView
          key={part}
          teil={data}
          kind={kind}
          answers={answers}
          onAnswer={onAnswer}
          result={null}
          wide={wide}
          tips={null}
          marks={markSource ? marks : null}
          marksMode="exam"
        />
      )
    }
  }

  const label =
    part === ORAL_PART ? t('oralCheck') : part === WRITING_KEY ? (busy ? t('grading') : t('gradeWriting')) : t('nextPart')

  const footer = (
    <>
      {error && part && <div className="w-full"><ErrorBanner message={error} /></div>}
      <ol className="ga-ui flex min-w-0 flex-1 basis-full gap-1.5 sm:basis-auto" aria-label={t('progressLabel', { n: Math.max(0, idx) + 1, total: parts.length })}>
        {groups.map((g) => {
          const Icon = PART_ICON[g.section]
          const current = part != null && g.parts.includes(part)
          const untouched = !current && !g.parts.some(done)
          return (
            <li key={g.section} className="min-w-0 flex-1" aria-current={current ? 'step' : undefined}>
              <span aria-hidden className="flex gap-0.5">
                {g.parts.map((p) => (
                  <span
                    key={p}
                    data-part={p}
                    data-state={done(p) ? 'done' : p === part ? 'cur' : 'todo'}
                    className={cn('block h-1.5 min-w-0 flex-1 rounded-ga-pill transition-colors duration-ga-base', done(p) ? 'bg-ga-navy' : p === part ? 'bg-ga-ink' : 'bg-ga-line')}
                  />
                ))}
              </span>
              <span className={cn('mt-1 hidden items-center gap-1 truncate text-ga-caption sm:flex', untouched ? 'text-ga-subtle' : 'text-ga-ink')}>
                <Icon size={12} aria-hidden /> <span lang="de" className="truncate">{t(`partShort.${g.section}`)}</span>
              </span>
            </li>
          )
        })}
      </ol>
      <button
        type="button"
        disabled={busy || !part || (part === WRITING_KEY && wordCount(text) === 0)}
        onClick={requestNext}
        className="ga-ui inline-flex min-h-11 items-center justify-center gap-1.5 rounded-ga-pill bg-ga-yellow px-5 text-ga-body font-semibold text-ga-ink shadow-ga-sm transition-[transform,opacity] duration-150 hover:opacity-95 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus disabled:opacity-50"
      >
        {label} <ArrowRight size={16} aria-hidden />
      </button>
    </>
  )

  return (
    <>
    <PracticeShell
      backHref={HUB}
      backLabel={t('leave')}
      onExit={requestExit}
      section={part && part !== ORAL_PART ? section : null}
      subtitle={t('runSubtitle', { n: Math.max(0, idx) + 1, total: parts.length })}
      title={part ? partName : t('finishing')}
      footer={footer}
    >
      {body}
    </PracticeShell>
    <ConfirmDialog
      open={submitOpen}
      onOpenChange={setSubmitOpen}
      tone="caution"
      title={t('submitTitle', { n: unanswered })}
      description={t('submitBody', { part: partName })}
      confirmLabel={t('submitConfirm')}
      cancelLabel={t('keepGoing')}
      destructive={false}
      loading={busy}
      onConfirm={() => void next()}
    />
    <ConfirmDialog
      open={exitOpen}
      onOpenChange={setExitOpen}
      title={t('exitTitle')}
      description={exitFailed ? t('exitFailed') : t('exitBody', { part: partName })}
      confirmLabel={exitFailed ? t('exitRetry') : t('exitConfirm')}
      cancelLabel={t('keepGoing')}
      destructive={false}
      loading={leaving}
      onConfirm={() => void saveAndLeave()}
    />
    </>
  )
}

/** Phần Nói: một lượt thi thử phần nói telc B1 với giám khảo AI, chấm theo tiêu chí telc. */
function OralCard() {
  const t = useTranslations('v2.student.diagnostic')
  return (
    <div className="mx-auto w-full max-w-[560px] px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-4 rounded-ga-lg border border-ga-line bg-ga-card p-6 shadow-ga-md sm:p-8">
        <Glyph icon={Mic} size="lg" tone="yellow" />
        <h2 className="font-ga-display text-ga-h2 text-ga-ink">{t('oralTitle')}</h2>
        <p className="ga-ui text-ga-body text-ga-muted">{t('oralBody')}</p>
        <ul className="ga-ui space-y-2 rounded-ga-sm bg-ga-surface-2/70 p-4 text-ga-small text-ga-ink">
          <li>{t('oralRule1')}</li>
          <li>{t('oralRule2')}</li>
          <li>{t('oralRule3')}</li>
        </ul>
        <Link
          href={oralHref({ provider: 'TELC', level: 'B1' })}
          className="ga-btn-gleam group ga-ui inline-flex min-h-12 items-center gap-2 self-start rounded-ga-pill bg-ga-ink px-6 text-ga-body font-semibold text-ga-card shadow-ga-sm transition-[transform,filter] duration-150 hover:-translate-y-0.5 hover:brightness-110 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus focus-visible:ring-offset-2"
        >
          <Mic size={17} aria-hidden /> {t('oralCta')}
        </Link>
        <p className="ga-ui text-ga-small text-ga-muted">{t('oralBack')}</p>
      </div>
    </div>
  )
}

// ─── kết quả ─────────────────────────────────────────────────────────────────

const RESULT_SKILLS = ['LESEN', 'HOEREN', 'SCHREIBEN', 'SPRECHEN'] as const

function DiagnosticResult({ view, onRetake }: { view: DiagnosticView; onRetake: () => void }) {
  const t = useTranslations('v2.student.diagnostic')
  const th = useTranslations('v2.student.examHub')
  const [plan, setPlan] = React.useState<ExamPlan | null>(null)
  React.useEffect(() => {
    examPlanApi.get().then(setPlan).catch(() => setPlan(null))
  }, [])

  const rows = RESULT_SKILLS.filter((s) => view.skills[s] != null).map((s) => ({ id: s, pct: view.skills[s] as number }))
  const weakest = rows.length ? rows.reduce((a, b) => (b.pct < a.pct ? b : a)) : null
  const mocks = plan?.weeks.flatMap((w) => w.tasks).filter((x) => x.type === 'FULL_EXAM' || x.type === 'DIAGNOSTIC_EXAM').length ?? 0
  const daily = plan?.weeklyMinutes ? Math.round(plan.weeklyMinutes / 7) : null

  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-7 px-4 py-8 sm:px-6">
      <h1 className="font-ga-display text-ga-h1 text-ga-ink">
        {weakest ? t('resultTitle', { skill: th(`skill.${weakest.id}`) }) : t('resultTitlePlain')}
      </h1>
      {view.shortForm && <p className="ga-ui -mt-4 text-ga-body text-ga-muted">{t('shortFormNote')}</p>}
      <div className="overflow-hidden rounded-ga-md border border-ga-line bg-ga-card shadow-ga-sm">
        {rows.map((r) => {
          const status = statusOf(r.pct)
          return (
            <div key={r.id} className="ga-ui grid min-h-16 grid-cols-[36px_minmax(0,1fr)_96px] items-center gap-x-3.5 gap-y-2 border-b border-ga-line px-4 py-3.5 last:border-b-0 sm:grid-cols-[36px_128px_minmax(0,1fr)_110px] sm:px-5">
              <Glyph icon={PART_ICON[r.id]} />
              <span>
                <span lang="de" className="block font-ga-display text-ga-h3 text-ga-ink">{th(`skill.${r.id}`)}</span>
                {(r.id === 'SCHREIBEN' || r.id === 'SPRECHEN') && <span className="block text-ga-caption text-ga-muted">{t('aiTag')}</span>}
              </span>
              <Bar pct={r.pct} className="col-span-2 col-start-2 row-start-2 sm:col-span-1 sm:col-start-auto sm:row-start-auto" />
              <span className={cn('text-right tabular-nums', STATUS_TEXT_CLASS[status])}>
                <b className="block text-ga-body font-bold">{r.pct}%</b>
                <span className="block text-ga-caption font-medium">{th(`status.${status}`)}</span>
              </span>
            </div>
          )
        })}
      </div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-5 gap-y-4 rounded-ga-lg border border-ga-border-strong bg-ga-yellow-tint p-5 shadow-ga-md sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:p-6">
        <Glyph icon={CalendarDays} tone="yellow" size="lg" />
        <div className="min-w-0">
          <h2 className="font-ga-display text-ga-h2 text-ga-ink">
            {plan?.status === 'ACTIVE' && plan.totalWeeks ? t('planReady', { n: plan.totalWeeks }) : t('planReadyPlain')}
          </h2>
          {plan?.status === 'ACTIVE' && daily != null && (
            <p className="ga-ui mt-1 text-ga-body text-ga-ink-2">{t('planMeta', { m: daily, k: mocks })}</p>
          )}
        </div>
        <Link
          href={HUB}
          className="ga-btn-gleam group ga-ui col-span-2 inline-flex min-h-12 items-center justify-center gap-2 rounded-ga-pill bg-ga-ink px-6 text-ga-body font-semibold text-ga-card shadow-ga-sm transition-[transform,filter] duration-150 hover:-translate-y-0.5 hover:brightness-110 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus focus-visible:ring-offset-2 sm:col-span-1"
        >
          {t('seeToday')} <ArrowRight size={17} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
      <button
        type="button"
        onClick={onRetake}
        className="ga-ui inline-flex min-h-10 items-center gap-1.5 self-start text-ga-small font-semibold text-ga-navy underline decoration-1 underline-offset-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus"
      >
        <RotateCcw size={14} aria-hidden /> {t('retake')}
      </button>
    </div>
  )
}
