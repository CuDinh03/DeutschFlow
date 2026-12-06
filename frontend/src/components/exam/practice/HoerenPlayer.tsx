'use client'

import * as React from 'react'
import { useTranslations } from 'next-intl'
import { Captions, Lock, Play, Repeat1, Repeat2, Square } from 'lucide-react'
import { cn } from '@/lib/utils'
import { prepareExamLine, speakExamLine, stopExamTts } from '@/components/features/exam-speaking/examTts'
import { canPlayAgain, NARRATOR_ROLE, normalizeTurns, playsLeft, type AudioTurn } from '@/components/exam/audioScript'
import type { SegmentVoices } from '@/components/exam/hoerenVoices'
import { MarkLayerContext, MarkedText } from '@/components/exam/marks/MarkedText'
import { blockText } from '@/components/exam/marks/marksBlocks'

/** Nghỉ sau câu báo số câu / câu dẫn tình huống trước khi vào nội dung (owner chốt 13/11/2026: 3–5 giây). */
export const LEAD_IN_PAUSE_MS = 4000
/** Nhịp thở khi đổi người nói — hai lượt lời dính liền nhau nghe như máy đọc. */
export const SPEAKER_CHANGE_PAUSE_MS = 350
/** Số lượt lời xin audio trước trong lúc lượt hiện tại đang phát. */
const PREPARE_AHEAD = 3

/** Một bước phát: `line` = dòng lời thoại đang sáng trên màn hình; `pauseAfter` = quãng nghỉ sau bước. */
interface PlayStep {
  line: number
  speaker: string
  text: string
  pauseAfter: number
  /** Persona tường minh của bước (bài nghe mỗi nhân vật một giọng); bỏ trống = giọng theo vai `speaker` như trước. */
  persona?: string
}

/**
 * Đổi các lượt lời thành các bước phát. Câu báo số câu nằm ngay đầu bài („Nummer 41. Ich fahre …", đề telc
 * Teil 1) được tách ra đọc bằng giọng người dẫn rồi nghỉ; câu dẫn tình huống (`LEAD_IN`, Teil 3) cũng nghỉ
 * như vậy. Lời thoại hiển thị không đổi (đánh dấu của học viên bám theo số dòng).
 */
/**
 * Máy chủ TTS từ chối câu dài hơn 500 ký tự (khi đó trình duyệt rơi về giọng máy, nghe rất khác). Một lượt lời
 * dài (bài Teil 1 thường ~600 ký tự) được cắt ở ranh giới câu thành các khúc ngắn, đọc nối nhau bằng cùng một giọng.
 */
export const TTS_CHUNK_MAX = 420

export function chunkText(text: string, max = TTS_CHUNK_MAX): string[] {
  const clean = text.trim()
  if (clean.length <= max) return clean ? [clean] : []
  const sentences = clean.match(/[^.!?…]+[.!?…]+["“”«»')\]]*\s*|[^.!?…]+$/g) ?? [clean]
  const out: string[] = []
  let cur = ''
  const push = () => {
    if (cur.trim()) out.push(cur.trim())
    cur = ''
  }
  for (const raw of sentences) {
    let piece = raw
    // Một câu đơn dài quá trần: cắt ở khoảng trắng gần nhất.
    while (piece.length > max) {
      push()
      const cut = piece.lastIndexOf(' ', max)
      const at = cut > 0 ? cut : max
      out.push(piece.slice(0, at).trim())
      piece = piece.slice(at)
    }
    if ((cur + piece).length > max) push()
    cur += piece
  }
  push()
  return out
}

export function playSteps(turns: AudioTurn[], voices?: SegmentVoices): PlayStep[] {
  const kept = turns.filter((x) => (x.text ?? '').trim())
  const lines = normalizeTurns(turns)
  const steps: PlayStep[] = []
  lines.forEach((ln, i) => {
    const leadIn = kept[i]?.kind === 'LEAD_IN'
    const announce = !leadIn ? /^(Nummer\s+\d+\.)\s+(\S[\s\S]*)$/.exec(ln.text) : null
    const body = announce ? announce[2] : ln.text
    // Có bảng giọng của đoạn: câu báo số câu và câu dẫn đọc bằng giọng người dẫn của Teil, lời thoại bằng giọng
    // của nhân vật. Số dòng, cách cắt khúc và quãng nghỉ không đổi.
    const narrator = voices ? { persona: voices.narrator } : null
    const own = voices ? { persona: (leadIn ? voices.narrator : voices.lines[i]) ?? voices.narrator } : null
    if (announce) steps.push({ line: i, speaker: NARRATOR_ROLE, text: announce[1], pauseAfter: LEAD_IN_PAUSE_MS, ...narrator })
    const chunks = chunkText(body)
    chunks.forEach((text, k) => {
      steps.push({ line: i, speaker: ln.speaker, text, pauseAfter: leadIn && k === chunks.length - 1 ? LEAD_IN_PAUSE_MS : 0, ...own })
    })
  })
  for (let k = 0; k < steps.length - 1; k++) {
    if (steps[k].pauseAfter === 0 && steps[k].speaker !== steps[k + 1].speaker) steps[k].pauseAfter = SPEAKER_CHANGE_PAUSE_MS
  }
  return steps
}

interface Props {
  turns: AudioTurn[]
  /** Tên bài nghe ("Đoạn 2 · câu 42", "Interview mit …"). */
  label: string
  /** Lượt nghe của đề (`max_plays`). Bỏ trống = không giới hạn (luyện thoải mái, sau khi kiểm tra). */
  maxPlays?: number
  /** Chưa tới bước nghe: nút khoá. */
  locked?: boolean
  /** Cho xem lời thoại (luyện thoải mái, sau khi kiểm tra). Thi thật thì KHÔNG — in lời là lộ đáp án. */
  transcript?: boolean
  /** Thi thật: không có nút dừng giữa chừng (băng đề không dừng). */
  allowStop?: boolean
  compact?: boolean
  onPlayStart?: () => void
  /** Phát xong một lượt (không tính lượt bị dừng): số lượt đã dùng. */
  onEnded?: (playsUsed: number) => void
  /**
   * Phạm vi khối đánh dấu của lời thoại (đợt 3b): `teil` hoặc id câu ⇒ dòng i là khối `h:<phạm vi>:<i>`.
   * Chỉ có tác dụng khi Teil cấp lớp đánh dấu (`MarkLayerContext`, sau khi kiểm tra).
   */
  markScope?: string
  /** Giọng của đoạn này (`assignHoerenVoices` ở cấp Teil). Bỏ trống = hai giọng theo vai như trước. */
  voices?: SegmentVoices
}

/**
 * Trình phát bài nghe của màn luyện thi (đợt (b), 07/11/2026). Đọc bằng giọng phòng thi
 * (`speakExamLine`: server TTS, hỏng thì giọng máy). Mỗi lượt bấm là một lượt nghe; hết lượt thì nút
 * tắt và nói rõ "đã hết lượt". Màn hình luôn cho biết AI đang nói — kể cả khi chỉ còn một giọng máy.
 */
export function HoerenPlayer({ turns, label, maxPlays, locked = false, transcript = false, allowStop = true, compact = false, onPlayStart, onEnded, markScope, voices }: Props) {
  const layer = React.useContext(MarkLayerContext)
  const t = useTranslations('v2.student.practice.hoeren')
  const ta = useTranslations('v2.student.examResult.audioPlayer')
  const lines = normalizeTurns(turns)
  const [used, setUsed] = React.useState(0)
  const [playing, setPlaying] = React.useState(false)
  const [active, setActive] = React.useState(-1)
  const [showText, setShowText] = React.useState(false)
  const runRef = React.useRef(0)
  const cancelWaitRef = React.useRef<(() => void) | null>(null)

  React.useEffect(() => () => {
    runRef.current += 1
    cancelWaitRef.current?.()
    stopExamTts()
  }, [])

  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(id)
        cancelWaitRef.current = null
        resolve()
      }
      const id = setTimeout(finish, ms)
      cancelWaitRef.current = finish
    })

  const left = playsLeft(maxPlays, used)
  const exhausted = !canPlayAgain(maxPlays, used)
  const speakers = turns.filter((x) => x.kind !== 'LEAD_IN' && x.text?.trim()).length

  const stop = () => {
    runRef.current += 1
    cancelWaitRef.current?.()
    stopExamTts()
    setPlaying(false)
    setActive(-1)
  }

  const play = async () => {
    if (playing || locked || exhausted) return
    runRef.current += 1
    const run = runRef.current
    const nextUsed = used + 1
    setUsed(nextUsed)
    setPlaying(true)
    onPlayStart?.()
    const steps = playSteps(turns, voices)
    for (let i = 0; i < steps.length; i++) {
      if (runRef.current !== run) return
      setActive(steps[i].line)
      // Xin trước audio của vài lượt kế tiếp để đổi người nói không bị khựng.
      for (const next of steps.slice(i + 1, i + 1 + PREPARE_AHEAD)) prepareExamLine(next.speaker, next.text, next.persona)
      const outcome = await speakExamLine(steps[i].speaker, steps[i].text, steps[i].persona)
      // Chỉ nghỉ khi câu vừa rồi thật sự phát ra tiếng (tắt tiếng / không có audio thì không bắt chờ).
      if (outcome === 'played' && steps[i].pauseAfter > 0 && i < steps.length - 1 && runRef.current === run) {
        await wait(steps[i].pauseAfter)
      }
    }
    if (runRef.current !== run) return
    setPlaying(false)
    setActive(-1)
    onEnded?.(nextUsed)
  }

  const nameOf = (idx: number) => {
    const src = turns[idx]
    if (src?.kind === 'LEAD_IN') return ta('leadIn')
    return src?.name ?? ta(lines[idx]?.speaker === 'PRUEFER' ? 'speakerA' : 'speakerB')
  }

  const status = locked
    ? t('lockedPlay')
    : playing
      ? maxPlays
        ? t('playingOf', { n: used, max: maxPlays })
        : t('playing')
      : left === null
        ? t('unlimited')
        : exhausted
          ? t('exhausted')
          : t('playsLeft', { n: left, max: maxPlays ?? 0 })
  const PlaysIcon = maxPlays === 1 ? Repeat1 : Repeat2

  return (
    <div className={cn('rounded-ga-md border border-ga-line bg-ga-card shadow-ga-sm', compact ? 'p-3' : 'p-4')}>
      <div className="flex items-center gap-3.5">
        <button
          type="button"
          onClick={playing ? (allowStop ? stop : undefined) : play}
          disabled={(!playing && (locked || exhausted)) || (playing && !allowStop)}
          aria-label={playing ? t('stop') : locked ? t('lockedPlay') : exhausted ? t('exhausted') : t('play')}
          className={cn(
            'grid shrink-0 place-items-center rounded-full bg-ga-ink text-ga-card transition-transform duration-150 hover:scale-[1.04] active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus focus-visible:ring-offset-2',
            compact ? 'h-10 w-10' : 'h-14 w-14',
          )}
        >
          {playing ? (
            <Square size={compact ? 14 : 18} aria-hidden fill="currentColor" />
          ) : locked ? (
            <Lock size={compact ? 15 : 20} aria-hidden />
          ) : (
            <Play size={compact ? 16 : 22} aria-hidden fill="currentColor" className="ml-0.5" />
          )}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <b className="ga-ui min-w-0 flex-1 truncate text-ga-body text-ga-ink">{label}</b>
            {maxPlays ? (
              <span className="inline-flex items-center gap-1.5" aria-hidden>
                <PlaysIcon size={15} className="text-ga-muted" />
                {Array.from({ length: maxPlays }, (_, i) => (
                  <span key={i} className={cn('h-2.5 w-2.5 rounded-full', i < (left ?? 0) ? 'bg-ga-ink' : 'border-[1.5px] border-ga-line-strong')} />
                ))}
              </span>
            ) : null}
          </div>
          <p className={cn('ga-ui mt-0.5 flex items-center gap-2 text-ga-small', exhausted && !playing ? 'text-ga-red' : 'text-ga-muted')} aria-live="polite">
            {playing && (
              <span aria-hidden className="inline-flex h-3.5 items-end gap-[2px]">
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className="w-[3px] animate-pulse rounded-sm bg-ga-navy motion-reduce:animate-none" style={{ height: `${6 + ((i * 5) % 9)}px`, animationDelay: `${i * 150}ms` }} />
                ))}
              </span>
            )}
            {status}
          </p>
        </div>
      </div>

      {(speakers > 1 || (transcript && showText)) && (
        <ol className={cn('ga-ui mt-3 space-y-1 border-t border-ga-line pt-3', compact && 'mt-2 pt-2')}>
          {lines.map((line, idx) => (
            <li key={idx} className={cn('flex min-w-0 gap-2 rounded-ga-xs px-2.5 py-1.5 text-ga-small transition-colors', active === idx && 'bg-ga-navy-soft')}>
              <span className={cn('shrink-0 font-semibold', turns[idx]?.kind === 'LEAD_IN' ? 'text-ga-muted' : 'text-ga-navy')}>{nameOf(idx)}</span>
              {transcript && showText ? (
                <span lang="de" className="min-w-0 break-words font-ga-display text-ga-body text-ga-ink">
                  {layer && markScope ? (
                    <MarkedText block={`h:${markScope}:${idx}`} text={blockText(line.text)} layer={layer} />
                  ) : (
                    line.text
                  )}
                </span>
              ) : (
                <span aria-hidden className="text-ga-subtle">{active === idx ? '▶' : '·'}</span>
              )}
            </li>
          ))}
        </ol>
      )}

      {transcript && (
        <button
          type="button"
          onClick={() => setShowText((v) => !v)}
          aria-pressed={showText}
          className="ga-ui mt-2.5 inline-flex min-h-9 items-center gap-1.5 text-ga-small font-semibold text-ga-navy underline decoration-1 underline-offset-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ga-focus"
        >
          <Captions size={15} aria-hidden />
          {showText ? t('hideTranscript') : t('transcript')}
        </button>
      )}
    </div>
  )
}
