'use client'

import * as React from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import {
  ArrowRight,
  BookOpenText,
  Check,
  CircleAlert,
  CircleCheck,
  Headphones,
  Loader2,
  Mic,
  PenLine,
  RotateCcw,
  Volume2,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { GaGlyph } from '@/components/ui-v2/GaGlyph'
import {
  availableAuthoredSkills,
  itemsOfSkill,
  readingPassageOf,
  submitSkillExercises,
  type AuthoredSkillKey,
  type SkillAnswerPayload,
  type SkillExerciseItem,
  type SkillExercises,
  type SkillExercisesSubmitResult,
} from '@/lib/skillExercises'

const SKILL_ICON: Record<AuthoredSkillKey, LucideIcon> = {
  LESEN: BookOpenText,
  HOEREN: Headphones,
  SPRECHEN: Mic,
  SCHREIBEN: PenLine,
}

const PASS_THRESHOLD = 70

interface Props {
  nodeId: number
  skillExercises: SkillExercises
  /** Đã hoàn thành cảnh trước đó hay chưa (mở lối "Luyện thêm" AI). */
  alreadyCompleted?: boolean
  onCompleted?: (result: SkillExercisesSubmitResult) => void
}

function speakGerman(text: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'de-DE'
  u.rate = 0.92
  window.speechSynthesis.speak(u)
}

/**
 * FE-2 — Runner bộ bài tập 4 kỹ năng soạn sẵn trên web (`content_json.skill_exercises`),
 * chuẩn giao diện Warm Modern German EdTech v3.4 (`TK-6` / `TK-8`).
 *
 * - Nộp trực tiếp lên `POST /api/skill-tree/{nodeId}/skill-exercises/submit` để máy chủ chấm.
 * - Phần Nói (`SPRECHEN`): tự luyện, không chấm điểm, không tốn lượt AI.
 * - Phần Luyện thêm (bài AI sinh): chỉ mở lối sau khi hoàn thành cảnh (owner chốt 19/11/2026).
 */
export function SkillExercisesRunner({ nodeId, skillExercises, alreadyCompleted = false, onCompleted }: Props) {
  const t = useTranslations('v2.student.skillRunner')
  const skills = React.useMemo(() => availableAuthoredSkills(skillExercises), [skillExercises])
  const [activeSkill, setActiveSkill] = React.useState<AuthoredSkillKey>(skills[0] ?? 'LESEN')
  const [answers, setAnswers] = React.useState<SkillAnswerPayload>({})
  const [submitting, setSubmitting] = React.useState(false)
  const [result, setResult] = React.useState<SkillExercisesSubmitResult | null>(null)
  const [showTranscript, setShowTranscript] = React.useState<Record<string, boolean>>({})
  const [showModelAnswer, setShowModelAnswer] = React.useState<Record<string, boolean>>({})

  React.useEffect(() => {
    if (skills.length > 0 && !skills.includes(activeSkill)) {
      setActiveSkill(skills[0])
    }
  }, [skills, activeSkill])

  const setAnswer = (skill: AuthoredSkillKey, idx: number, value: number | string) => {
    if (result) return
    setAnswers((prev) => ({
      ...prev,
      [skill]: {
        ...(prev[skill] ?? {}),
        [String(idx)]: { answer: value },
      },
    }))
  }

  const answeredCount = (skill: AuthoredSkillKey) => {
    const map = answers[skill] ?? {}
    return Object.values(map).filter((v) => v.answer !== '' && v.answer !== undefined).length
  }

  const totalAnswered = skills.reduce((sum, s) => sum + answeredCount(s), 0)
  const totalItems = skills.reduce((sum, s) => sum + itemsOfSkill(skillExercises, s).length, 0)

  const handleSubmit = async () => {
    setSubmitting(true)
    const res = await submitSkillExercises(nodeId, answers)
    setSubmitting(false)
    setResult(res)
    if (res.outcome === 'completed' || res.outcome === 'alreadyDone') {
      onCompleted?.(res)
    }
  }

  const handleRetry = () => {
    setResult(null)
    setAnswers({})
    setShowTranscript({})
    setShowModelAnswer({})
  }

  if (skills.length === 0) return null

  const items = itemsOfSkill(skillExercises, activeSkill)
  const passage = activeSkill === 'LESEN' ? readingPassageOf(skillExercises) : null
  const passed =
    result != null && (result.outcome === 'completed' || result.outcome === 'alreadyDone')
  const showExtraAiPractice = alreadyCompleted || passed

  return (
    <div className="ga-ui flex flex-col gap-5" data-testid="skill-exercises-runner">
      {/* Kết quả sau khi nộp */}
      {result && (
        <section
          className="rounded-ga-lg border border-ga-line bg-ga-card p-5 shadow-ga-md"
          data-testid="skill-runner-result"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-ga-eyebrow uppercase text-ga-muted">{t('resultEyebrow')}</p>
              <h2 className="mt-1 font-ga-display text-ga-h2 text-ga-ink">
                {result.outcome === 'failed'
                  ? t('resultFailed')
                  : passed
                    ? t('resultPassed')
                    : t('resultNotPassed', { threshold: PASS_THRESHOLD })}
              </h2>
            </div>
            {result.scorePercent != null && (
              <span className="font-ga-display text-ga-stat leading-none tabular-nums text-ga-ink">
                {Math.round(result.scorePercent)}%
              </span>
            )}
          </div>

          {result.scorePercent != null && (
            <div className="relative mt-4 h-2.5 overflow-hidden rounded-ga-pill bg-ga-side-active">
              <span
                className={cn(
                  'block h-full rounded-ga-pill transition-[width] duration-300',
                  passed ? 'bg-ga-green' : 'bg-ga-orange',
                )}
                style={{ width: `${Math.min(100, Math.max(0, Math.round(result.scorePercent)))}%` }}
              />
              <span
                aria-hidden
                className="absolute inset-y-0 w-0.5 bg-ga-ink"
                style={{ left: `${PASS_THRESHOLD}%` }}
              />
            </div>
          )}

          <p
            className={cn(
              'mt-3 inline-flex items-center gap-1.5 text-ga-small font-semibold',
              result.outcome === 'failed'
                ? 'text-ga-red'
                : passed
                  ? 'text-ga-green'
                  : 'text-ga-orange',
            )}
          >
            {passed ? <CircleCheck size={16} aria-hidden /> : <CircleAlert size={16} aria-hidden />}
            {result.message ??
              (passed ? t('passHint', { threshold: PASS_THRESHOLD }) : t('retryHint', { threshold: PASS_THRESHOLD }))}
          </p>

          {Object.keys(result.perSkill).length > 0 && (
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {skills.map((sk) => {
                const stat = result.perSkill[sk]
                if (!stat) return null
                return (
                  <div
                    key={sk}
                    className="rounded-ga-sm border border-ga-line bg-ga-bg px-3 py-2.5"
                  >
                    <span className="block text-ga-caption text-ga-muted">{t(`skill.${sk}`)}</span>
                    <b className="font-ga-display text-ga-h3 tabular-nums text-ga-ink">
                      {stat.scored > 0 ? `${stat.correct}/${stat.scored}` : t('selfPracticeTag')}
                    </b>
                  </div>
                )
              })}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleRetry}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-ga-pill border-[1.5px] border-ga-line-strong bg-ga-card px-4 text-ga-small font-semibold text-ga-ink hover:bg-ga-side-active focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus"
            >
              <RotateCcw size={15} aria-hidden /> {t('retryBtn')}
            </button>
            {showExtraAiPractice && (
              <Link
                href={`/v2/student/practice/${nodeId}`}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-ga-pill bg-ga-ink px-5 text-ga-small font-semibold text-ga-card shadow-ga-sm hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus"
              >
                {t('extraAiPractice')} <ArrowRight size={15} aria-hidden />
              </Link>
            )}
          </div>
        </section>
      )}

      {/* Thanh chọn 4 kỹ năng */}
      <div
        role="tablist"
        aria-label={t('tabsLabel')}
        className="flex flex-wrap gap-2 rounded-ga-md border border-ga-line bg-ga-card p-2 shadow-ga-sm"
      >
        {skills.map((sk) => {
          const Icon = SKILL_ICON[sk]
          const active = sk === activeSkill
          const done = answeredCount(sk)
          const total = itemsOfSkill(skillExercises, sk).length
          return (
            <button
              key={sk}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveSkill(sk)}
              className={cn(
                'inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-ga-pill px-3.5 py-2 text-ga-small font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus',
                active
                  ? 'bg-ga-ink text-ga-card shadow-ga-sm'
                  : 'text-ga-ink hover:bg-ga-side-active',
              )}
            >
              <Icon size={15} aria-hidden />
              <span>{t(`skill.${sk}`)}</span>
              <span
                className={cn(
                  'rounded-ga-pill px-2 py-0.5 text-ga-caption tabular-nums',
                  active ? 'bg-ga-card/20 text-ga-card' : 'bg-ga-side-active text-ga-muted',
                )}
              >
                {done}/{total}
              </span>
            </button>
          )
        })}
      </div>

      {/* Ghi chú riêng cho kỹ năng Nói: tự luyện không tính điểm */}
      {activeSkill === 'SPRECHEN' && (
        <div className="flex items-start gap-3 rounded-ga-md border border-ga-line bg-ga-navy-soft px-4 py-3 text-ga-small text-ga-ink">
          <GaGlyph icon={Mic} size="sm" />
          <p className="leading-relaxed">{t('speakingSelfNote')}</p>
        </div>
      )}

      {/* Bài đọc của LESEN */}
      {passage?.text_de && (
        <article className="rounded-ga-md border border-ga-line bg-ga-card p-5 shadow-ga-sm">
          <p className="mb-2 text-ga-eyebrow uppercase text-ga-muted">
            {passage.text_type || t('readingPassage')}
          </p>
          <p lang="de" className="whitespace-pre-line font-ga-display text-ga-body-lg leading-relaxed text-ga-ink">
            {passage.text_de}
          </p>
          {passage.text_vi_hint && (
            <p className="mt-3 border-t border-ga-line pt-2.5 text-ga-small text-ga-muted">
              {passage.text_vi_hint}
            </p>
          )}
        </article>
      )}

      {/* Danh sách câu hỏi của kỹ năng đang chọn */}
      <div className="flex flex-col gap-3.5">
        {items.map((item, idx) => {
          const val = answers[activeSkill]?.[String(idx)]?.answer
          const itemKey = `${activeSkill}-${idx}`
          return (
            <ExerciseCard
              key={itemKey}
              skill={activeSkill}
              index={idx}
              item={item}
              value={val}
              locked={result != null}
              showTranscript={!!showTranscript[itemKey]}
              onToggleTranscript={() =>
                setShowTranscript((prev) => ({ ...prev, [itemKey]: !prev[itemKey] }))
              }
              showModel={!!showModelAnswer[itemKey]}
              onToggleModel={() =>
                setShowModelAnswer((prev) => ({ ...prev, [itemKey]: !prev[itemKey] }))
              }
              onChange={(v) => setAnswer(activeSkill, idx, v)}
            />
          )
        })}
      </div>

      {/* Thanh nộp bài */}
      {!result && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-ga-md border border-ga-line bg-ga-card p-4 shadow-ga-sm">
          <span className="text-ga-small text-ga-muted tabular-nums">
            {t('progressSummary', { done: totalAnswered, total: totalItems, threshold: PASS_THRESHOLD })}
          </span>
          <button
            type="button"
            disabled={submitting || totalAnswered === 0}
            onClick={() => void handleSubmit()}
            className="inline-flex min-h-11 items-center gap-2 rounded-ga-pill bg-ga-yellow px-6 text-ga-body font-semibold text-ga-ink shadow-ga-sm transition-transform duration-150 hover:-translate-y-px hover:brightness-[0.97] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus"
            data-testid="skill-runner-submit"
          >
            {submitting ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Check size={16} aria-hidden />}
            {submitting ? t('submitting') : t('submitAll')}
          </button>
        </div>
      )}
    </div>
  )
}

function ExerciseCard({
  skill,
  index,
  item,
  value,
  locked,
  showTranscript,
  onToggleTranscript,
  showModel,
  onToggleModel,
  onChange,
}: {
  skill: AuthoredSkillKey
  index: number
  item: SkillExerciseItem
  value: number | string | undefined
  locked: boolean
  showTranscript: boolean
  onToggleTranscript: () => void
  showModel: boolean
  onToggleModel: () => void
  onChange: (v: number | string) => void
}) {
  const t = useTranslations('v2.student.skillRunner')
  const isTrueFalse = item.type === 'READ_TRUE_FALSE' || item.type === 'TRUE_FALSE'
  const isMc = (Array.isArray(item.options) && item.options.length > 0) || isTrueFalse
  const isReorder = item.type === 'REORDER_WORDS' && Array.isArray(item.words) && item.words.length > 0
  const isSpeaking = skill === 'SPRECHEN'

  const mcOptions = isTrueFalse
    ? ['Richtig', 'Falsch']
    : item.options ?? []

  return (
    <article className="rounded-ga-md border border-ga-line bg-ga-card p-4 shadow-ga-sm sm:p-5">
      <div className="mb-2.5 flex flex-wrap items-center gap-2">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ga-side-active text-ga-caption font-semibold tabular-nums text-ga-ink">
          {index + 1}
        </span>
        {item.instruction_vi && (
          <p className="min-w-0 flex-1 text-ga-small font-semibold text-ga-ink">{item.instruction_vi}</p>
        )}
      </div>

      {/* Audio TTS cho Hören */}
      {item.audio_transcript && (
        <div className="mb-3 flex flex-wrap items-center gap-2.5 rounded-ga-sm border border-ga-line bg-ga-bg px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => speakGerman(item.audio_transcript ?? '')}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-ga-pill bg-ga-ink px-4 text-ga-small font-semibold text-ga-card hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus"
          >
            <Volume2 size={15} aria-hidden /> {t('listenAudio')}
          </button>
          {locked && (
            <button
              type="button"
              onClick={onToggleTranscript}
              className="text-ga-small font-semibold text-ga-navy underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus"
            >
              {showTranscript ? t('hideTranscript') : t('showTranscript')}
            </button>
          )}
          {locked && showTranscript && (
            <p lang="de" className="w-full pt-1 font-ga-display text-ga-body text-ga-ink">
              {item.audio_transcript}
            </p>
          )}
        </div>
      )}

      {/* Câu hỏi / phát biểu */}
      {item.question_vi && <p className="mb-2 text-ga-body text-ga-ink">{item.question_vi}</p>}
      {item.statement_de && (
        <p lang="de" className="mb-3 font-ga-display text-ga-body-lg text-ga-ink">
          {item.statement_de}
        </p>
      )}
      {item.sentence_with_blank && (
        <p lang="de" className="mb-3 rounded-ga-sm bg-ga-side-active px-3.5 py-2.5 font-ga-display text-ga-body-lg text-ga-ink">
          {item.sentence_with_blank}
        </p>
      )}
      {item.sentence_vi && <p className="mb-2 text-ga-small text-ga-muted">{item.sentence_vi}</p>}

      {/* Dạng Nói tự luyện */}
      {isSpeaking ? (
        <div className="space-y-3">
          {(item.sentence_de || item.question_de || item.prompt) && (
            <p lang="de" className="rounded-ga-sm border border-ga-line bg-ga-bg px-4 py-3 font-ga-display text-ga-h3 text-ga-ink">
              {item.sentence_de ?? item.question_de ?? item.prompt}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {(item.sentence_de || item.question_de || item.prompt) && (
              <button
                type="button"
                onClick={() => speakGerman(item.sentence_de ?? item.question_de ?? item.prompt ?? '')}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-ga-pill border-[1.5px] border-ga-line-strong bg-ga-card px-4 text-ga-small font-semibold text-ga-ink hover:bg-ga-side-active focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus"
              >
                <Volume2 size={15} aria-hidden /> {t('listenSample')}
              </button>
            )}
            <button
              type="button"
              disabled={locked}
              aria-pressed={value === 'spoken'}
              onClick={() => onChange(value === 'spoken' ? '' : 'spoken')}
              className={cn(
                'inline-flex min-h-10 items-center gap-1.5 rounded-ga-pill border px-4 text-ga-small font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus',
                value === 'spoken'
                  ? 'border-ga-green bg-ga-green-soft text-ga-green'
                  : 'border-ga-line-strong bg-ga-card text-ga-ink hover:bg-ga-side-active',
              )}
            >
              <Check size={15} aria-hidden />
              {value === 'spoken' ? t('spokenDone') : t('markSpoken')}
            </button>
          </div>
        </div>
      ) : isMc ? (
        <div className="grid gap-2">
          {mcOptions.map((opt, oIdx) => {
            const picked = isTrueFalse
              ? value === (oIdx === 0 ? 'true' : 'false')
              : value === oIdx
            return (
              <button
                key={oIdx}
                type="button"
                disabled={locked}
                aria-pressed={picked}
                onClick={() => onChange(isTrueFalse ? (oIdx === 0 ? 'true' : 'false') : oIdx)}
                className={cn(
                  'flex min-h-11 items-center gap-3 rounded-ga-sm border-[1.5px] px-3.5 py-2.5 text-left text-ga-body transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus',
                  picked
                    ? 'border-ga-ink bg-ga-yellow-soft font-semibold text-ga-ink'
                    : 'border-ga-line-strong bg-ga-card text-ga-ink hover:bg-ga-side-active',
                )}
              >
                <span
                  className={cn(
                    'grid h-7 w-7 shrink-0 place-items-center rounded-full border text-ga-caption font-semibold',
                    picked
                      ? 'border-ga-ink bg-ga-ink text-ga-card'
                      : 'border-ga-line-strong bg-ga-card text-ga-muted',
                  )}
                >
                  {String.fromCharCode(65 + oIdx)}
                </span>
                <span lang="de" className="min-w-0 flex-1">
                  {opt}
                </span>
              </button>
            )
          })}
        </div>
      ) : isReorder ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {(item.words ?? []).map((w, wi) => (
              <button
                key={`${w}-${wi}`}
                type="button"
                disabled={locked}
                onClick={() => {
                  const cur = typeof value === 'string' ? value.trim() : ''
                  onChange(cur ? `${cur} ${w}` : w)
                }}
                lang="de"
                className="min-h-9 rounded-ga-pill border border-ga-line-strong bg-ga-bg px-3 text-ga-small font-medium text-ga-ink hover:bg-ga-side-active focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus"
              >
                {w}
              </button>
            ))}
          </div>
          <input
            type="text"
            lang="de"
            disabled={locked}
            value={typeof value === 'string' ? value : ''}
            onChange={(e) => onChange(e.target.value)}
            placeholder={t('reorderPlaceholder')}
            className="min-h-11 w-full rounded-ga-sm border-[1.5px] border-ga-line-strong bg-ga-card px-3.5 text-ga-body text-ga-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus"
          />
        </div>
      ) : (
        <div className="space-y-2.5">
          <input
            type="text"
            lang="de"
            disabled={locked}
            value={typeof value === 'string' ? value : ''}
            onChange={(e) => onChange(e.target.value)}
            placeholder={item.hint_vi || t('inputPlaceholder')}
            className="min-h-11 w-full rounded-ga-sm border-[1.5px] border-ga-line-strong bg-ga-card px-3.5 text-ga-body text-ga-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus"
          />
          {skill === 'SCHREIBEN' && (item.expected_answer || typeof item.correct_answer === 'string') && (
            <div>
              <button
                type="button"
                onClick={onToggleModel}
                className="text-ga-small font-semibold text-ga-navy underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus"
              >
                {showModel ? t('hideModel') : t('showModel')}
              </button>
              {showModel && (
                <p lang="de" className="mt-1.5 rounded-ga-sm bg-ga-yellow-soft px-3 py-2 text-ga-small text-ga-ink">
                  {item.expected_answer ?? String(item.correct_answer)}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Giải thích sau khi nộp */}
      {locked && item.explanation_vi && (
        <div className="mt-3 rounded-ga-sm border border-ga-line bg-ga-bg px-3.5 py-2.5 text-ga-small text-ga-ink">
          {item.explanation_vi}
        </div>
      )}
    </article>
  )
}
