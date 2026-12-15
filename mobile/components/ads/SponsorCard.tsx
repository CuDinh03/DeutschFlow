import { useEffect, useRef, useState } from 'react'
import { Linking, Pressable, View } from 'react-native'
import { ExternalLink } from 'lucide-react-native'
import api from '@/lib/api'
import { radius, space, useTheme } from '@/lib/theme'
import { Card, Icon, ThemedText } from '@/components/ui'
import { isOrgPlan, isTrialActive, usePlanStore } from '@/stores/usePlanStore'

export interface SponsorPlacement {
  id: number
  slug: string
  sponsorName: string
  badgeLabel: string
  headline: string
  body: string
  ctaLabel: string
  targetUrl: string
  houseAd: boolean
}

/**
 * Thẻ tài trợ ngữ cảnh cho Mobile (Wave 2 — Direct Sponsor, phát hành 100% qua Expo OTA,
 * không cần Ad SDK hay ATT/IDFA).
 *
 * Luật hiển thị nghiêm ngặt:
 * - TẮT hoàn toàn với học viên trả phí (PRO/ULTRA), học viên đang Trial 7 ngày đầu và
 *   học viên thuộc trung tâm B2B (`source === 'ORG'`).
 * - Chỉ hiện khi backend có chiến dịch active cho `surface=MOBILE_HOME` và URL an toàn (`https://`).
 */
export function SponsorCard() {
  const { colors } = useTheme()
  const plan = usePlanStore((s) => s.plan)
  const isPro = usePlanStore((s) => s.isPro)
  const trialActive = isTrialActive(plan)
  const orgStudent = isOrgPlan(plan)
  const eligible = plan !== null && !isPro && !trialActive && !orgStudent

  const [item, setItem] = useState<SponsorPlacement | null>(null)
  const impressedId = useRef<number | null>(null)

  useEffect(() => {
    if (!eligible) {
      setItem(null)
      return
    }
    let mounted = true
    void api
      .get<SponsorPlacement>('/public/sponsors/active', { params: { surface: 'MOBILE_HOME' } })
      .then((res) => {
        if (!mounted || res.status !== 200 || !res.data?.targetUrl?.startsWith('https://')) return
        setItem(res.data)
        if (impressedId.current !== res.data.id) {
          impressedId.current = res.data.id
          void api
            .post('/public/sponsors/events', {
              placementId: res.data.id,
              eventType: 'IMPRESSION',
              surface: 'MOBILE_HOME',
            })
            .catch(() => undefined)
        }
      })
      .catch(() => undefined)
    return () => {
      mounted = false
    }
  }, [eligible])

  if (!eligible || !item) return null

  const onPress = () => {
    void api
      .post('/public/sponsors/events', {
        placementId: item.id,
        eventType: 'CLICK',
        surface: 'MOBILE_HOME',
      })
      .catch(() => undefined)
    void Linking.openURL(item.targetUrl).catch(() => undefined)
  }

  return (
    <Card
      style={{
        marginHorizontal: space[5],
        marginTop: space[5],
        borderColor: colors.border,
        backgroundColor: colors.surfaceSunken,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[2] }}>
        <View
          style={{
            borderRadius: radius.full,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: space[2],
            paddingVertical: 2,
          }}
        >
          <ThemedText variant="caption" color="muted">
            {item.badgeLabel || 'Đối tác tài trợ'}
          </ThemedText>
        </View>
        <ThemedText variant="caption" color="muted">
          {item.sponsorName}
        </ThemedText>
      </View>

      <ThemedText variant="title" style={{ marginTop: space[2] }}>
        {item.headline}
      </ThemedText>
      <ThemedText variant="caption" color="muted" style={{ marginTop: space[1] }}>
        {item.body}
      </ThemedText>

      <Pressable
        accessibilityRole="link"
        onPress={onPress}
        style={({ pressed }) => ({
          marginTop: space[3],
          alignSelf: 'flex-start',
          flexDirection: 'row',
          alignItems: 'center',
          gap: space[1],
          borderRadius: radius.full,
          borderWidth: 1,
          borderColor: colors.textPrimary,
          backgroundColor: colors.surface,
          paddingHorizontal: space[3],
          paddingVertical: space[2],
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <ThemedText variant="label">{item.ctaLabel}</ThemedText>
        <Icon icon={ExternalLink} size={13} color="primary" />
      </Pressable>
    </Card>
  )
}
