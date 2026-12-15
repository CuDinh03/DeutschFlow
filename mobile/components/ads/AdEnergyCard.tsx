import { View } from 'react-native'
import { space, radius, useTheme } from '@/lib/theme'
import { Button, Card, Pill, ThemedText } from '@/components/ui'
import { usePlanStore } from '@/stores/usePlanStore'
import { useAdStore } from '@/stores/useAdStore'
import { isAdEligible, remainingRewardedToday } from '@/lib/ads/adPolicy'
import { presentAiEnergySheet } from '@/lib/ads/aiEnergyPrompt'

/**
 * Thẻ "Năng lượng AI miễn phí" trên màn Hôm nay (Warm Modern v3.4).
 * Chỉ hiển thị cho học viên `DEFAULT` hết trial khi server bật `app.ads.enabled=true`.
 */
export function AdEnergyCard() {
  const { colors } = useTheme()
  const plan = usePlanStore((s) => s.plan)
  const config = useAdStore((s) => s.config)

  if (!config || !config.enabled || !config.eligible) return null
  if (!isAdEligible(plan)) return null

  const remainingAds = remainingRewardedToday(config)

  const openTopUp = () => {
    presentAiEnergySheet({
      placement: 'HOME_TOPUP',
      rewardTokensPerView: config.rewardTokensPerView,
      remainingTodayAds: remainingAds,
      rewardDailyCap: config.rewardDailyCap,
      adBonusRemaining: config.adBonusRemaining,
    })
  }

  return (
    <Card
      style={{
        marginHorizontal: space[5],
        marginTop: space[5],
        borderColor: colors.borderStrong,
        backgroundColor: colors.surface,
      }}
    >
      <View style={{ gap: space[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[2] }}>
          <Pill label="Năng lượng AI miễn phí" tone="accent" glyph="xp" />
          <ThemedText variant="caption" color="muted">
            Còn {remainingAds}/{config.rewardDailyCap} lượt hôm nay
          </ThemedText>
        </View>

        <View style={{ gap: 2 }}>
          <ThemedText variant="title">
            {config.adBonusRemaining.toLocaleString('vi-VN')} token còn lại hôm nay
          </ThemedText>
          <ThemedText variant="caption" color="muted">
            Xem 1 quảng cáo ngắn để nhận +{config.rewardTokensPerView.toLocaleString('vi-VN')} token luyện nói &amp; chấm bài.
          </ThemedText>
        </View>

        <View style={{ borderRadius: radius.md }}>
          <Button
            label={
              remainingAds > 0
                ? `Nạp +${config.rewardTokensPerView.toLocaleString('vi-VN')} token miễn phí`
                : 'Đã hết lượt nạp miễn phí hôm nay'
            }
            variant="secondary"
            disabled={remainingAds <= 0}
            onPress={openTopUp}
          />
        </View>
      </View>
    </Card>
  )
}
