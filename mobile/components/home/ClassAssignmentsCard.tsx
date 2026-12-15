import { View } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { ChevronRight } from 'lucide-react-native'
import { fetchMyClasses } from '@/lib/studentClassesApi'
import { summarizePendingClasses } from '@/lib/classAssignmentsSummary'
import { useAuthStore } from '@/stores/useAuthStore'
import { isOrgPlan, usePlanStore } from '@/stores/usePlanStore'
import { radius, space, useTheme } from '@/lib/theme'
import { Card, GaGlyph, Icon, Pill, ThemedText } from '@/components/ui'

export { summarizePendingClasses, type ClassAssignmentsSummary } from '@/lib/classAssignmentsSummary'

/**
 * Thẻ "Bài giao lớp & Lớp học" trên màn Hôm nay (BF-09 — B2B2C).
 * - Tự ẩn với học viên B2C chưa tham gia lớp nào (không thêm nhiễu giao diện).
 * - Khi học viên thuộc trung tâm (`ORG`) hoặc có lớp đang học: hiện ngay số bài chưa nộp,
 *   tên bài mới nhất và đi thẳng tới màn lớp chỉ bằng 1 chạm.
 */
export function ClassAssignmentsCard() {
  const { colors } = useTheme()
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn)
  const plan = usePlanStore((s) => s.plan)
  const isOrg = isOrgPlan(plan)

  const { data: classes } = useQuery({
    queryKey: ['my-classes-home'],
    queryFn: fetchMyClasses,
    enabled: isLoggedIn,
    staleTime: 60_000,
    retry: false,
  })

  const summary = summarizePendingClasses(classes ?? [])
  if (!summary) return null
  if (summary.totalPending === 0 && !isOrg) return null

  const { primaryClass, totalPending, classCount } = summary
  const onOpen = () => {
    if (classCount === 1) {
      router.push(`/(student)/classes/${primaryClass.id}`)
      return
    }
    router.push('/(student)/classes')
  }

  return (
    <View style={{ marginHorizontal: space[5], marginTop: space[4] }}>
      <Card
        onPress={onOpen}
        bordered
        style={{
          borderColor: totalPending > 0 ? colors.accent : colors.borderStrong,
          backgroundColor: colors.surface,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[3] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], flex: 1 }}>
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: radius.md,
                backgroundColor: totalPending > 0 ? colors.accentSoft : colors.surfaceSunken,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <GaGlyph name={totalPending > 0 ? 'baigiao' : 'lophoc'} size={20} ink="primary" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <ThemedText variant="bodyStrong" numberOfLines={1}>
                {primaryClass.name}
              </ThemedText>
              <ThemedText variant="caption" color="muted" numberOfLines={1}>
                {totalPending > 0
                  ? primaryClass.latestAssignmentTopic || `Bạn có ${totalPending} bài giao chưa nộp`
                  : plan?.orgName
                    ? `Lớp học tại ${plan.orgName}`
                    : 'Xem bài học và bài tập của lớp'}
              </ThemedText>
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[1] }}>
            {totalPending > 0 ? (
              <Pill label={`${totalPending} bài`} tone="accent" />
            ) : null}
            <Icon icon={ChevronRight} size={16} color="muted" />
          </View>
        </View>
      </Card>
    </View>
  )
}
