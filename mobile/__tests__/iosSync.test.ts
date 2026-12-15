jest.mock('@/lib/analytics', () => ({
  captureEvent: jest.fn(),
}))

import { resolveUniversalLinkPath } from '@/lib/universalLinkRoute'
import {
  MAX_PROMPTS_PER_YEAR,
  MIN_GAP_MS,
  MIN_STREAK_FOR_REVIEW,
  shouldTriggerStoreReview,
} from '@/lib/storeReview'
import { summarizePendingClasses } from '@/lib/classAssignmentsSummary'
import type { MyClassroom } from '@/lib/studentClassesApi'

describe('iOS Sync — Universal Links, Store Review ASO & BF-09 Home Classes', () => {
  it('resolveUniversalLinkPath ánh xạ đúng các URL web sang màn hình iOS', () => {
    expect(resolveUniversalLinkPath('https://mydeutschflow.com/phong-van/koch/')).toBe(
      '/(student)/speaking?occupation=koch',
    )
    expect(resolveUniversalLinkPath('https://mydeutschflow.com/de/phong-van/mfa')).toBe(
      '/(student)/speaking?occupation=mfa',
    )
    expect(resolveUniversalLinkPath('https://mydeutschflow.com/luyen-thi/telc-b1/')).toBe('/(student)/exam')
    expect(resolveUniversalLinkPath('https://mydeutschflow.com/cam-nang/phong-van-tieng-duc-nghe-bep/')).toBe(
      '/(student)/guide',
    )
    expect(resolveUniversalLinkPath('/tra-tu/')).toBe('/(student)/guide')
    expect(resolveUniversalLinkPath('/chi-phi/')).toBe('/(student)/upgrade')
    expect(resolveUniversalLinkPath('https://mydeutschflow.com/v2/onboarding?occupation=koch')).toBe(
      '/(auth)/onboarding?occupation=koch',
    )
    expect(resolveUniversalLinkPath('https://mydeutschflow.com/v2/activate?token=abc')).toBe('/(auth)/login')
    expect(resolveUniversalLinkPath('/(student)/srs')).toBe('/(student)/srs')
  })

  it('shouldTriggerStoreReview tuân thủ Apple 5.6.1 (streak >= 3, cooldown 60 ngày, tối đa 3 lần/năm)', () => {
    const now = new Date('2026-12-15T12:00:00Z').getTime()
    expect(shouldTriggerStoreReview([], { streakDays: MIN_STREAK_FOR_REVIEW - 1 }, now)).toBe(false)
    expect(shouldTriggerStoreReview([], { streakDays: MIN_STREAK_FOR_REVIEW, isBlocked: true }, now)).toBe(false)
    expect(shouldTriggerStoreReview([], { streakDays: MIN_STREAK_FOR_REVIEW }, now)).toBe(true)

    // Chưa đủ 60 ngày kể từ lần hỏi gần nhất → chặn
    expect(shouldTriggerStoreReview([now - (MIN_GAP_MS - 1000)], { streakDays: 7 }, now)).toBe(false)
    expect(shouldTriggerStoreReview([now - (MIN_GAP_MS + 1000)], { streakDays: 7 }, now)).toBe(true)

    // Đã hỏi đủ 3 lần trong 365 ngày → chặn
    const threeTimes = Array.from({ length: MAX_PROMPTS_PER_YEAR }, (_, i) => now - (i + 1) * (MIN_GAP_MS + 10_000))
    expect(shouldTriggerStoreReview(threeTimes, { streakDays: 14 }, now)).toBe(false)
  })

  it('summarizePendingClasses ưu tiên lớp có nhiều bài chưa nộp nhất cho thẻ BF-09', () => {
    expect(summarizePendingClasses([])).toBeNull()
    const makeClass = (id: number, name: string, pendingCount: number): MyClassroom => ({
      id,
      name,
      teachers: [],
      assignmentCount: 5,
      pendingCount,
      submittedCount: 0,
      gradedCount: 0,
      avgScore: null,
      latestAssignmentTopic: pendingCount > 0 ? `Bài tập lớp ${name}` : null,
      latestAssignmentDueDate: null,
      lessonTotal: 10,
      lessonCompleted: 3,
      joinedAt: null,
    })

    const summary = summarizePendingClasses([makeClass(1, 'A2 Sáng', 0), makeClass(2, 'B1 Tối', 3), makeClass(3, 'B1 Kèm', 1)])
    expect(summary).not.toBeNull()
    expect(summary!.totalPending).toBe(4)
    expect(summary!.classCount).toBe(3)
    expect(summary!.primaryClass.id).toBe(2)
  })
})
