'use client'

import { useEffect, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { nodeTitles } from '@/lib/learning/nodeTitle'
import {
  ArrowLeft,
  AudioLines,
  BookOpen,
  BookOpenText,
  Check,
  GraduationCap,
  Headphones,
  Hourglass,
  Mic,
  PenLine,
  RotateCcw,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import { completeTheoryNode } from '@/lib/theoryNodeCompletion'
import { submitNodeExercises } from '@/lib/nodeSubmission'
import { collectExercises, isScored } from '@/lib/nodeExercises'
import api from '@/lib/api'
import { useNodeSessionStore } from '@/stores/useNodeSessionStore'
import { useStudentPracticeSession } from '@/hooks/useStudentPracticeSession'
import { usePageTimeTracker } from '@/hooks/usePageTimeTracker'
import { useTracking } from '@/hooks/useTracking'
import GrammarView from '@/components/learn/GrammarView'
import ReadingView from '@/components/learn/ReadingView'
import ListeningView from '@/components/learn/ListeningView'
import SpeakingView from '@/components/learn/SpeakingView'
import WritingView from '@/components/learn/WritingView'
import SessionRecap from '@/components/learn/SessionRecap'
import { nextSkillToPractice, parsePracticeOverview } from '@/lib/roadmap-tree/practiceStats'
import type { Skill } from '@/lib/skills'
import PhonemeCoach from '@/components/learn/PhonemeCoach'
import { GaCap, GaCard, GaGlyph, LoadingState } from '@/components/ui-v2'
import { LessonShell } from '@/components/learn/LessonShell'
import { SkillExercisesRunner } from '@/components/learn/SkillExercisesRunner'
import { hasSkillExercises } from '@/lib/skillExercises'

/**
 * /v2/student/learn/[nodeId] — 5 view học của một node (vỏ Galerie).
 *
 * Port của /student/learn/node/[nodeId]. GIỮ NGUYÊN:
 *   · store `useNodeSessionStore` (GET /skill-tree/node/{nodeId}/session) — import lại, không copy;
 *   · các view `@/components/learn/*` (Grammar/Reading/Listening/Speaking/Writing/PhonemeCoach)
 *     — dùng nguyên, nên phần thân bài vẫn giữ style riêng của chúng; chỉ VỎ trang đổi sang Galerie;
 *   · luật vượt node: Nghe/Đọc 100%, Nói/Viết/Phát âm ≥ 80, Ngữ pháp chỉ cần xem xong;
 *   · PostHog: usePageTimeTracker('learn_node') + trackFeatureAction('lesson', started|completed).
 *
 * Đổi so với v1: nút quay lại trỏ /v2/student/roadmap (v1 trỏ /roadmap/tree — cây v1 sắp xoá), và
 * thêm cửa sang runner luyện 4 kỹ năng `/v2/student/practice/{nodeId}` (backend đã sống, nhưng
 * trong v1 KHÔNG trang nào link tới practice-node — nó là trang mồ côi chỉ vào được bằng URL tay).
 */

type ViewKey = 'grammar' | 'reading' | 'listening' | 'speaking' | 'writing' | 'phoneme'

// Icon nét Lucide — cùng bộ với menu (GaIcon/GaShellNav), thay emoji để đồng bộ theme.
const VIEW_TABS: { key: ViewKey; tKey: string; icon: LucideIcon }[] = [
  { key: 'grammar', tKey: 'grammar', icon: BookOpen },
  { key: 'reading', tKey: 'reading', icon: BookOpenText },
  { key: 'listening', tKey: 'listening', icon: Headphones },
  { key: 'speaking', tKey: 'speaking', icon: Mic },
  { key: 'writing', tKey: 'writing', icon: PenLine },
  { key: 'phoneme', tKey: 'phoneme', icon: AudioLines },
]

interface RoadmapState {
  nodeId: number
  title: string
  /** Ngày trong giáo trình (A1 chạy 1..30); null với node ngoài trục ngày. */
  dayNumber: number | null
  index: number
  total: number
  percent: number
  nextNodeId: number | null
  nextNodeTitle: string | null
}

/** Đúng shape của `RoadmapNodeDto` (`GET /roadmap/me`): `title` = tiếng Đức, `subtitle` = tiếng Việt. */
interface RoadmapDtoNode {
  id: number
  title?: string
  subtitle?: string
  dayNumber?: number | null
}

/**
 * Đường về cây giữ nguyên ngữ cảnh: mở đúng tab cây và chọn đúng node vừa học.
 * Trang lộ trình đọc `?tab=` và `?node=` trong effect đầu (URL-as-state, T7), nên
 * không có hai tham số này thì người học rơi về tab mặc định và mất chỗ đang đứng.
 */
function roadmapHref(nodeId: number): string {
  return `/v2/student/roadmap?tab=tree&node=${nodeId}`
}

export default function V2StudentLearnNodePage() {
  usePageTimeTracker('learn_node')
  const params = useParams()
  const router = useRouter()
  const nodeId = Number(params?.nodeId)

  // `learn` là namespace gốc (messages/{vi,en,de}.json) — các view con cũng dùng chính nó, nên
  // dùng lại thay vì nhân bản chuỗi sang v2.
  const locale = useLocale()
  const tLearn = useTranslations('learn')
  const t = useTranslations('v2.student.learnNode')
  const tRunner = useTranslations('v2.student.skillRunner')
  const tSkills = useTranslations('v2.student.roadmap.tree.skillNames')
  const [authoredMode, setAuthoredMode] = useState(false)

  const { me, loading: meLoading, targetLevel, streakDays } = useStudentPracticeSession()
  const { trackFeatureAction } = useTracking()
  const {
    session,
    loading,
    error,
    activeView,
    setActiveView,
    fetchSession,
    reset,
    tabCompletion,
    tabScores,
    itemAnswers,
    markTabCompleted,
    resetTabCompletion,
  } = useNodeSessionStore()

  // Ghi nhận hoàn thành lên máy chủ chỉ MỘT lần cho mỗi node (F-19). Effect hoàn thành chạy lại mỗi
  // khi tabScores đổi, nên thiếu chốt này là bắn trùng và lần thứ hai ăn 400 "đã hoàn thành rồi".
  const completionSentForRef = useRef<number | null>(null)
  const [completionNotice, setCompletionNotice] = useState<string | null>(null)

  const [showRecap, setShowRecap] = useState(false)
  /** Kỹ năng đầu tiên chưa đạt ngưỡng của node này — chỉ hỏi khi màn tổng kết mở (L3c). */
  const [weakSkill, setWeakSkill] = useState<Skill | null>(null)

  // L3c — màn tổng kết mời luyện đúng kỹ năng còn yếu của node vừa học.
  // Chỉ hỏi khi tổng kết đã mở: đây là gợi ý sau bài, không phải dữ liệu để dựng trang, nên không
  // được thêm một nhịp mạng vào đường tới nội dung. Lỗi thì bỏ qua — mất gợi ý, không mất lối đi.
  useEffect(() => {
    if (!showRecap || !Number.isFinite(nodeId)) return
    let cancelled = false
    api
      .get(`/skill-tree/${nodeId}/practice`)
      .then((res) => {
        if (cancelled) return
        setWeakSkill(nextSkillToPractice(parsePracticeOverview(res.data)))
      })
      .catch(() => {
        if (!cancelled) setWeakSkill(null)
      })
    return () => {
      cancelled = true
    }
  }, [showRecap, nodeId])
  const [phonemeSuccess, setPhonemeSuccess] = useState<Set<number>>(new Set())
  const [roadmapState, setRoadmapState] = useState<RoadmapState | null>(null)

  /** Ngưỡng vượt node — giữ nguyên v1. */
  const getRequiredTabs = (): { tab: ViewKey; threshold: number }[] => {
    const c = session?.content
    if (!c) return []
    const tabs: { tab: ViewKey; threshold: number }[] = []
    if (c.theory_cards?.length > 0 || c.vocabulary?.length > 0) tabs.push({ tab: 'grammar', threshold: 0 })
    if (c.reading_passage) tabs.push({ tab: 'reading', threshold: 100 })
    if (c.audio_content) tabs.push({ tab: 'listening', threshold: 100 })
    if (c.writing_prompt) tabs.push({ tab: 'writing', threshold: 80 })
    if (c.phrases?.length > 0 || c.examples?.length > 0) tabs.push({ tab: 'speaking', threshold: 80 })
    if (c.vocabulary?.length > 0) tabs.push({ tab: 'phoneme', threshold: 80 })
    return tabs
  }

  // Auto-hoàn thành khi đủ điều kiện (score-based) — giữ nguyên v1.
  useEffect(() => {
    if (!session?.content || showRecap) return
    const required = getRequiredTabs()
    if (required.length === 0) return

    const allAttempted = required.every(({ tab }) => tabCompletion[tab])
    const allPassed = required.every(({ tab, threshold }) =>
      threshold === 0 ? tabCompletion[tab] : tabScores[tab] >= threshold,
    )

    if (allAttempted && allPassed) {
      setShowRecap(true)
      // Hoàn thành node trước đây chỉ đổi state trong trình duyệt, không hề gọi máy chủ, nên lộ
      // trình đứng im ở 0/46 (F-19/F-22). Hai đường, backend đã tách sẵn và cố tình chặn chéo:
      //   · node CÓ mục chấm được  → `POST /skill-tree/{nodeId}/submit`, máy chủ tự chấm lại
      //     `item_answers` theo đáp án gốc (client không tự khai điểm để mở khoá được);
      //   · node lý thuyết thuần   → `POST /skill-tree/{nodeId}/complete`.
      // Gọi nhầm đường sẽ ăn 400 và HIỆN ra, chứ không im lặng.
      if (completionSentForRef.current !== nodeId) {
        completionSentForRef.current = nodeId
        const coMucChamDuoc = collectExercises(session?.content?.exercises).some(isScored)
        const ketQua = coMucChamDuoc
          ? submitNodeExercises(nodeId, itemAnswers, tabScores.grammar ?? 0).then((r) =>
              r.outcome === 'notPassed'
                ? { outcome: 'failed' as const, message: t('scoreBelowThreshold', { score: r.scorePercent ?? 0 }) }
                : { outcome: r.outcome === 'failed' ? ('failed' as const) : ('saved' as const), message: r.message },
            )
          : completeTheoryNode(nodeId)
        void ketQua.then((result) => {
          // Chỉ 'alreadyDone' và 'saved' là im lặng. Mọi thứ khác phải hiện — nuốt ở đây là tái lập
          // đúng bẫy F-18: học viên tưởng đã lưu, thực ra chưa.
          if (result.outcome === 'failed') setCompletionNotice(result.message)
        })
      }
      trackFeatureAction('lesson', 'completed', {
        node_id: nodeId,
        node_title: session?.titleVi,
        cefr: targetLevel,
        tab_scores: tabScores,
        roadmap_percent: roadmapState?.percent,
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, tabCompletion, tabScores, showRecap])

  // Vị trí node trong lộ trình (GET /roadmap/me) — dùng cho thanh tiến độ + "bài kế tiếp".
  useEffect(() => {
    if (!nodeId) return
    let cancelled = false

    const loadRoadmapState = async () => {
      try {
        const { data } = await api.get('/roadmap/me')
        if (cancelled || !Array.isArray(data)) return
        const idx = data.findIndex((node: { id: number }) => node.id === nodeId)
        if (idx < 0) return
        // RoadmapNodeDto = { title (title_de), subtitle (title_vi), … } — KHÔNG có `titleVi`.
        // Bản v1 đọc `titleVi` nên nhánh tiếng Việt không bao giờ trúng và luôn rơi về tiêu đề Đức.
        const current = data[idx] as RoadmapDtoNode
        const next = data[idx + 1] as RoadmapDtoNode | undefined
        setRoadmapState({
          nodeId: current.id,
          title: nodeTitles(current, locale).primary || `Node ${current.id}`,
          dayNumber: current.dayNumber ?? null,
          index: idx + 1,
          total: data.length,
          percent: data.length > 0 ? Math.round(((idx + 1) / data.length) * 100) : 0,
          nextNodeId: next?.id ?? null,
          nextNodeTitle: next ? nodeTitles(next, locale).primary || null : null,
        })
      } catch {
        if (!cancelled) setRoadmapState(null)
      }
    }

    void loadRoadmapState()
    return () => {
      cancelled = true
    }
    // `locale` nằm trong deps vì tiêu đề chặng chốt ngay lúc dựng `roadmapState`: node chỉ có bản
    // Đức (`title`) và bản dịch (`subtitle`), `nodeTitles` chọn bản nào theo ngôn ngữ đang xem.
    // Đổi ngôn ngữ kéo thêm một lượt `/roadmap/me` — hiếm, và bộ chuyển ngôn ngữ vốn đã `router.refresh()`.
  }, [nodeId, locale])

  // W3 audit lag 02/09: fetchSession từng chờ `me` (hook auth xong) — nội dung bài học xếp hàng
  // sau 2 nhịp mạng dù chỉ cần nodeId. Giờ bắn ngay khi mount: người chưa đăng nhập nhận 401 và
  // hook vẫn đá về /login như cũ (phí đúng 1 request), còn mọi học viên hợp lệ được tải bài học
  // song song với /auth/me. UI vẫn chờ `me` mới render — chỉ REQUEST là chạy trước.
  useEffect(() => {
    if (!nodeId) return
    reset()
    void fetchSession(nodeId)
    trackFeatureAction('lesson', 'started', { node_id: nodeId, cefr: targetLevel })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, nodeId])

  if (meLoading || !me) return <LoadingState label={tLearn('loading')} />

  const required = getRequiredTabs()
  const allAttempted = required.length > 0 && required.every(({ tab }) => tabCompletion[tab])
  const allPassed = required.every(({ tab, threshold }) =>
    threshold === 0 ? tabCompletion[tab] : tabScores[tab] >= threshold,
  )
  const showRetryBanner = allAttempted && !allPassed && !showRecap

  const vocab = session?.content?.vocabulary ?? []

  const handlePhonemeSuccess = (idx: number, score: number) => {
    if (score < 80) return
    setPhonemeSuccess((prev) => {
      const next = new Set(prev).add(idx)
      const totalWords = Math.min(vocab.length, 5)
      if (next.size >= totalWords * 0.8) markTabCompleted('phoneme', score)
      return next
    })
  }

  /**
   * Tiến độ trong BÀI = số tab bắt buộc đã làm xong / tổng tab bắt buộc. Đây là con số có thật
   * (luật vượt node đã định nghĩa `required`), khác hẳn với thanh vị-trí-trong-lộ-trình ở dưới —
   * hai thanh đo hai thứ khác nhau nên đứng ở hai chỗ khác nhau và mang hai nhãn khác nhau.
   */
  const doneRequired = required.filter(({ tab }) => tabCompletion[tab]).length

  return (
    <LessonShell
      mode="learn"
      onModeChange={(next) => {
        if (next === 'practice') router.push(`/v2/student/practice/${nodeId}`)
      }}
      chapter={
        session?.moduleNumber != null
          ? `Module ${session.moduleNumber} · ${session.moduleTitleVi ?? ''}`
          : (session?.moduleTitleVi ?? null)
      }
      title={
        roadmapState?.dayNumber != null
          ? t('dayPrefix', { n: roadmapState.dayNumber, title: session?.titleVi ?? tLearn('lesson') })
          : (session?.titleVi ?? tLearn('lesson'))
      }
      subtitle={session?.titleDe ?? null}
      objective={session?.content?.overview?.vi ?? null}
      estimatedMinutes={session?.estimatedMinutes ?? null}
      progress={required.length > 0 ? { current: doneRequired, total: required.length } : null}
      onExit={() => router.push(roadmapHref(nodeId))}
    >
      <>
          {/* Shell đã mang tiêu đề · tiếng Đức · module · mục tiêu · tiến độ. Chỗ này vì thế chỉ
              còn hai thứ shell KHÔNG nói — huy hiệu cấp độ, phần thưởng XP — nên nó là một DẢI gọn
              chứ không phải một thẻ có đệm dày: giữ nguyên thẻ cũ sau khi rút ruột thì còn lại một
              ô gần như trống, trông như lỗi hơn là như thiết kế. */}
          {session && (
            <div className="ga-ui flex flex-wrap items-center gap-2 text-[11px]">
              {/* `session.emoji` là DỮ LIỆU (`skill_tree_nodes.emoji`), không phải lựa chọn giao diện:
                  in thẳng ra thì mỗi hệ điều hành vẽ một kiểu, luôn nhiều màu và không nhận
                  `currentColor` — lệch hẳn nét với icon Lucide của chính trang này. Dịch sang icon
                  qua `emojiIconMap` (xem GaGlyph). */}
              <GaGlyph emoji={session.emoji} size="sm" />
              <span className="rounded-ga-pill bg-ga-accent-soft px-2 py-0.5 font-bold text-ga-accent">
                {session.cefrLevel}
              </span>
              <span className="text-ga-subtle">+{session.xpReward} XP</span>
            </div>
          )}

          {/* Vị trí trong LỘ TRÌNH — khác hẳn thanh tiến độ trong BÀI ở header, nên đứng riêng và
              mang nhãn riêng để hai con số không bị đọc nhầm thành một. */}
          {/* Buộc theo `roadmapState`, KHÔNG theo `session`: `/roadmap/me` có thể hỏng hoặc không
              chứa node này, và một thẻ rỗng trông như lỗi tải hơn là như "không có dữ liệu". */}
          {roadmapState && (
            <GaCard className="p-5">
              <div>
                  {/* `roadmapContext`/`completedInRoadmap` KHÔNG có trong namespace `learn` — trang v1
                      gọi hai khoá này nên next-intl in ra chính tên khoá. Ở đây khai báo trong
                      v2.student.learnNode (đủ 3 locale) thay vì bê nguyên lỗi sang. */}
                  <div className="ga-ui flex items-center justify-between gap-2 text-[12px]">
                    <GaCap>{t('roadmapContext')}</GaCap>
                    <span className="min-w-0 truncate text-ga-muted">{roadmapState.title}</span>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <span className="h-2 flex-1 overflow-hidden rounded-ga-pill bg-ga-border">
                      <span
                        className="block h-full rounded-ga-pill bg-ga-yellow"
                        style={{ width: `${roadmapState.percent}%` }}
                      />
                    </span>
                    <span className="ga-ui whitespace-nowrap text-[11.5px] font-semibold text-ga-ink">
                      {roadmapState.index}/{roadmapState.total}
                    </span>
                  </div>
                  <p className="ga-ui mt-1 text-[11.5px] text-ga-subtle">
                    {roadmapState.percent}% {t('completedInRoadmap')}
                  </p>
              </div>
            </GaCard>
          )}

          {loading && <LoadingState label={tLearn('loadingLesson')} />}

          {/* Bài chưa sinh xong (AI đang tạo) */}
          {error && !loading && (
            <GaCard className="px-6 py-14 text-center">
              <p className="font-ga-display text-[20px] font-medium text-ga-ink">{tLearn('aiCreating')}</p>
              <p className="ga-ui mt-2 text-[13.5px] text-ga-muted">{tLearn('comeBackLater')}</p>
              <button
                type="button"
                onClick={() => router.push(roadmapHref(nodeId))}
                className="ga-ui mt-5 inline-flex items-center gap-2 rounded-ga bg-ga-accent px-5 py-2.5 text-[13.5px] font-semibold text-ga-accent-ink transition-opacity hover:opacity-90"
              >
                <ArrowLeft size={15} aria-hidden /> {tLearn('backToRoadmap')}
              </button>
            </GaCard>
          )}

          {/* Node A2/B1 chưa có nội dung */}
          {session && !session.hasContent && !loading && !error && (
            <GaCard className="px-6 py-12 text-center">
              <GaGlyph icon={GraduationCap} size="lg" tone="plain" className="mx-auto mb-4" />
              <span className="ga-ui mb-2 inline-block rounded-ga-pill bg-ga-accent-soft px-2 py-0.5 text-[11px] font-bold text-ga-accent">
                {session.cefrLevel}
              </span>
              <p className="font-ga-display text-[20px] font-medium text-ga-ink">{session.titleVi}</p>
              <p className="ga-ui mt-1 text-[13.5px] italic text-ga-muted">{session.titleDe}</p>
              {session.descriptionVi && (
                <p className="ga-ui mx-auto mt-2 max-w-sm text-[13px] text-ga-subtle">
                  {session.descriptionVi}
                </p>
              )}
              <div className="mx-auto mt-5 max-w-sm rounded-ga border border-ga-line bg-ga-yellow-soft px-5 py-4">
                <p className="ga-ui flex items-center justify-center gap-1.5 text-[13.5px] font-semibold text-ga-ink">
                  <Hourglass size={14} aria-hidden />
                  {t('contentPendingTitle')}
                </p>
                <p className="ga-ui mt-1 text-[12.5px] text-ga-muted">
                  {t('contentPendingDesc', { level: session.cefrLevel })}
                </p>
              </div>
            </GaCard>
          )}

          {/* 6 view học + Bộ bài 4 kỹ năng soạn sẵn (FE-2) */}
          {session?.hasContent && session.content && (
            <>
              <div className="flex gap-1.5 overflow-x-auto rounded-ga-md border border-ga-line bg-ga-card p-1.5 shadow-ga-sm">
                {VIEW_TABS.map((tab) => {
                  const isDone = tabCompletion[tab.key]
                  const isActive = !authoredMode && activeView === tab.key
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setAuthoredMode(false)
                        setActiveView(tab.key)
                      }}
                      aria-pressed={isActive}
                      className={`ga-ui flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-ga-pill px-3.5 py-2 text-[12.5px] font-semibold transition-colors lg:min-h-0 ${
                        isActive
                          ? 'bg-ga-ink text-ga-bg shadow-ga-sm'
                          : isDone
                            ? 'bg-ga-green-soft text-ga-green'
                            : 'text-ga-muted hover:bg-ga-side-active hover:text-ga-ink'
                      }`}
                    >
                      {isDone ? <Check size={14} aria-hidden /> : <tab.icon size={14} aria-hidden />}
                      <span className="hidden sm:inline">{tLearn(tab.tKey as never)}</span>
                    </button>
                  )
                })}
                {hasSkillExercises(session.content.skill_exercises) && (
                  <button
                    type="button"
                    onClick={() => setAuthoredMode(true)}
                    aria-pressed={authoredMode}
                    className={`ga-ui ml-auto flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-ga-pill px-3.5 py-2 text-ga-small font-semibold transition-colors lg:min-h-0 ${
                      authoredMode
                        ? 'bg-ga-yellow text-ga-ink shadow-ga-sm'
                        : 'border border-ga-line-strong bg-ga-bg text-ga-ink hover:bg-ga-side-active'
                    }`}
                  >
                    <GraduationCap size={14} aria-hidden />
                    <span>{tRunner('tabTitle')}</span>
                  </button>
                )}
              </div>

              {authoredMode && session.content.skill_exercises ? (
                <SkillExercisesRunner
                  nodeId={nodeId}
                  skillExercises={session.content.skill_exercises}
                  alreadyCompleted={session.userStatus === 'COMPLETED'}
                  onCompleted={() => setShowRecap(true)}
                />
              ) : (
                <>

              {showRetryBanner && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-ga border border-ga-line bg-ga-yellow-soft p-4">
                  <div className="min-w-0">
                    <p className="ga-ui flex items-center gap-1.5 text-[13.5px] font-semibold text-ga-ink">
                      <TriangleAlert size={14} aria-hidden />
                      {t('retryTitle')}
                    </p>
                    <p className="ga-ui mt-0.5 text-[12.5px] text-ga-muted">{t('retryDesc')}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      resetTabCompletion()
                      setPhonemeSuccess(new Set())
                    }}
                    className="ga-ui inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-ga bg-ga-accent px-4 py-2 text-[12.5px] font-semibold text-ga-accent-ink transition-opacity hover:opacity-90 lg:min-h-0"
                  >
                    <RotateCcw size={14} aria-hidden />
                    {t('retryCta')}
                  </button>
                </div>
              )}

              <div>
                {activeView === 'grammar' && (
                  <GrammarView content={session.content} isLocked={tabCompletion.grammar} />
                )}
                {activeView === 'reading' && (
                  <ReadingView content={session.content} isLocked={tabCompletion.reading} />
                )}
                {activeView === 'listening' && (
                  <ListeningView content={session.content} isLocked={tabCompletion.listening} />
                )}
                {activeView === 'speaking' && (
                  <SpeakingView content={session.content} isLocked={tabCompletion.speaking} />
                )}
                {activeView === 'writing' && (
                  <WritingView content={session.content} isLocked={tabCompletion.writing} />
                )}
                {activeView === 'phoneme' && (
                  <div className="space-y-4">
                    <p className="ga-ui text-center text-[12.5px] text-ga-muted">
                      {tLearn('practicePronunciation')}
                    </p>
                    <PhonemeCoach
                      target={vocab[0]?.german ?? session.titleDe ?? 'Guten Tag'}
                      meaningVi={vocab[0]?.meaning ?? ''}
                      onSuccess={(score) => handlePhonemeSuccess(0, score)}
                    />
                    {vocab.length > 1 && (
                      <div className="space-y-3">
                        <GaCap>{tLearn('otherWords')}</GaCap>
                        {vocab.slice(1, 5).map((v, i) => (
                          <PhonemeCoach
                            key={v.id ?? i + 1}
                            target={v.german}
                            meaningVi={v.meaning}
                            onSuccess={(score) => handlePhonemeSuccess(i + 1, score)}
                          />
                        ))}
                      </div>
                    )}
                    {tabCompletion.phoneme && (
                      <div className="rounded-ga border border-ga-line bg-ga-green-soft p-4 text-center">
                        <p className="ga-ui text-[13.5px] font-semibold text-ga-green">
                          {tLearn('phonemeSuccess')}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {!showRecap && (
                <p className="ga-ui text-center text-[12.5px] text-ga-subtle">{tLearn('completionHint')}</p>
              )}
                </>
              )}
            </>
          )}

          {/* Ghi nhận hoàn thành lên máy chủ thất bại — nói thẳng, đừng để học viên tưởng đã lưu. */}
          {completionNotice && (
            <div
              role="alert"
              className="border border-ga-red/40 bg-ga-red-soft px-4 py-3 text-[14px] text-ga-ink"
            >
              <strong className="font-semibold">{t('progressNotSaved')}</strong> {completionNotice}
            </div>
          )}
      </>

      {/* Recap khi vượt node */}
      {showRecap && session && (
        <SessionRecap
          xpEarned={session.xpReward ?? 150}
          vocabCount={session.content?.vocabulary?.length ?? 0}
          streakDays={streakDays}
          nextNodeTitle={roadmapState?.nextNodeTitle ?? undefined}
          practiceSkillLabel={weakSkill ? tSkills(weakSkill) : null}
          onPractice={
            weakSkill
              ? () => {
                  setShowRecap(false)
                  router.push(`/v2/student/practice/${nodeId}/${weakSkill}`)
                }
              : undefined
          }
          onBack={() => {
            setShowRecap(false)
            router.push(roadmapHref(nodeId))
          }}
          onNext={() => {
            setShowRecap(false)
            if (roadmapState?.nextNodeId) router.push(`/v2/student/learn/${roadmapState.nextNodeId}`)
            else router.push(roadmapHref(nodeId))
          }}
        />
      )}
    </LessonShell>
  )
}
