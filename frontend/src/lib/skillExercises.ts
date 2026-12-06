import api, { apiMessage } from '@/lib/api'
import { classifyNodeSubmitError, type NodeSubmitOutcome } from '@/lib/nodeSubmission'

export type AuthoredSkillKey = 'LESEN' | 'HOEREN' | 'SPRECHEN' | 'SCHREIBEN'

export const AUTHORED_SKILL_ORDER: AuthoredSkillKey[] = ['LESEN', 'HOEREN', 'SPRECHEN', 'SCHREIBEN']

export interface SkillExerciseItem {
  type: string
  instruction_vi?: string
  explanation_vi?: string
  audio_transcript?: string
  question_vi?: string
  options?: string[]
  correct_index?: number
  sentence_with_blank?: string
  sentence_vi?: string
  hint_vi?: string
  grammar_rule_vi?: string
  correct_answer?: string | boolean
  accept_also?: string[]
  statement_de?: string
  words?: string[]
  correct_order?: string[]
  translation_vi?: string
  sentence_de?: string
  question_de?: string
  prompt?: string
  expected_answer?: string
  focus_sounds?: string[]
  grading_keywords?: string[]
}

export interface LesenBlock {
  reading_passage?: { text_de?: string; text_type?: string; text_vi_hint?: string }
  exercises?: SkillExerciseItem[]
}

export interface SkillExercises {
  HOEREN?: SkillExerciseItem[]
  SPRECHEN?: SkillExerciseItem[]
  LESEN?: LesenBlock | SkillExerciseItem[]
  SCHREIBEN?: SkillExerciseItem[]
}

export type SkillAnswerPayload = Record<string, Record<string, { answer: number | string }>>

export interface SkillExercisesSubmitResult {
  outcome: NodeSubmitOutcome
  scorePercent: number | null
  perSkill: Record<string, { scored: number; correct: number }>
  message: string | null
}

/** Trả về danh sách câu hỏi của từng kỹ năng (LESEN có thể bọc trong `{ reading_passage, exercises }`). */
export function itemsOfSkill(se: SkillExercises | null | undefined, skill: AuthoredSkillKey): SkillExerciseItem[] {
  if (!se) return []
  if (skill === 'LESEN') {
    const raw = se.LESEN
    if (!raw) return []
    return Array.isArray(raw) ? raw : raw.exercises ?? []
  }
  const list = se[skill]
  return Array.isArray(list) ? list : []
}

export function readingPassageOf(se: SkillExercises | null | undefined) {
  if (!se?.LESEN || Array.isArray(se.LESEN)) return null
  return se.LESEN.reading_passage ?? null
}

export function availableAuthoredSkills(se: SkillExercises | null | undefined): AuthoredSkillKey[] {
  return AUTHORED_SKILL_ORDER.filter((k) => itemsOfSkill(se, k).length > 0)
}

export function hasSkillExercises(se: SkillExercises | null | undefined): boolean {
  return availableAuthoredSkills(se).length > 0
}

/**
 * Nộp bộ bài tập 4 kỹ năng soạn sẵn (`content_json.skill_exercises`) lên máy chủ chấm
 * (`POST /api/skill-tree/{nodeId}/skill-exercises/submit`). Không bao giờ ném lỗi.
 */
export async function submitSkillExercises(
  nodeId: number,
  skillAnswers: SkillAnswerPayload,
): Promise<SkillExercisesSubmitResult> {
  try {
    const { data } = await api.post<{
      completed?: boolean
      scorePercent?: number
      perSkill?: Record<string, { scored: number; correct: number }>
    }>(`/skill-tree/${nodeId}/skill-exercises/submit`, {
      skill_answers: skillAnswers,
    })
    const scorePercent = typeof data?.scorePercent === 'number' ? data.scorePercent : null
    return {
      outcome: data?.completed ? 'completed' : 'notPassed',
      scorePercent,
      perSkill: data?.perSkill ?? {},
      message: null,
    }
  } catch (err: unknown) {
    const status = (err as { response?: { status?: number } })?.response?.status ?? 0
    const base = classifyNodeSubmitError(status, apiMessage(err))
    return {
      ...base,
      perSkill: {},
    }
  }
}
