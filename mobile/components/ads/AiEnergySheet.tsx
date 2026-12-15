import { useEffect, useState } from 'react'
import { Modal, ScrollView, View } from 'react-native'
import { router } from 'expo-router'
import { radius, space, useTheme } from '@/lib/theme'
import { Button, GaGlyph, ThemedText } from '@/components/ui'
import { captureEvent } from '@/lib/analytics'
import { PAYWALL_ENABLED } from '@/lib/paywall'
import {
  registerAiEnergyPresenter,
  type AiEnergyPromptPayload,
} from '@/lib/ads/aiEnergyPrompt'
import { requestRewardedAdTopUp } from '@/lib/ads/adManager'

/**
 * Sheet "Nạp năng lượng AI miễn phí" mount MỘT lần ở `app/_layout.tsx` (cùng pattern
 * `AiConsentHost` và `MinorAudioBlockedHost`).
 *
 * Chỉ mở cho học viên `DEFAULT` đã hết trial khi server bật `app.ads.enabled=true`.
 * Đưa ra 2 lựa chọn rõ ràng, không ép buộc:
 *   1) Xem 1 quảng cáo ngắn (~30s) nhận `+rewardTokensPerView` token AI trong ngày VN.
 *   2) Nâng cấp PRO (khi PAYWALL_ENABLED) để học liền mạch không quảng cáo.
 */
export function AiEnergyHost() {
  const c = useTheme().colors
  const [payload, setPayload] = useState<AiEnergyPromptPayload | null>(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null)

  useEffect(() => {
    registerAiEnergyPresenter((next) => {
      captureEvent('ai_energy_sheet_shown', { placement: next.placement })
      setFeedback(null)
      setBusy(false)
      setPayload(next)
    })
    return () => registerAiEnergyPresenter(null)
  }, [])

  const close = () => {
    if (busy) return
    setPayload(null)
    setFeedback(null)
  }

  const goUpgrade = () => {
    if (busy) return
    setPayload(null)
    setFeedback(null)
    router.push('/(student)/upgrade')
  }

  const watchAd = async () => {
    if (!payload || busy) return
    setBusy(true)
    setFeedback(null)
    captureEvent('rewarded_ad_started', { placement: payload.placement })
    const res = await requestRewardedAdTopUp(payload.placement)
    setBusy(false)
    if (res.ok) {
      captureEvent('rewarded_ad_granted', { placement: payload.placement, rewardTokens: res.rewardTokens })
      setFeedback({
        tone: 'success',
        text: `Đã cộng +${res.rewardTokens.toLocaleString('vi-VN')} token AI hôm nay. Bạn có thể tiếp tục học ngay.`,
      })
      setTimeout(() => {
        setPayload(null)
        setFeedback(null)
      }, 1200)
      return
    }
    captureEvent('rewarded_ad_failed', { placement: payload.placement, reason: res.reason })
    setFeedback({ tone: 'danger', text: res.message })
  }

  return (
    <Modal visible={payload !== null} transparent animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' }}>
        <View
          style={{
            backgroundColor: c.bg,
            borderTopLeftRadius: radius.xl,
            borderTopRightRadius: radius.xl,
            paddingHorizontal: space[6],
            paddingTop: space[6],
            paddingBottom: space[8],
            maxHeight: '88%',
          }}
        >
          <ScrollView showsVerticalScrollIndicator={false}>
            {payload ? (
              <View style={{ gap: space[4] }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
                  <View
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: radius.md,
                      backgroundColor: c.accentSoft,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <GaGlyph name="xp" size={24} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <ThemedText variant="caption" color="muted">
                      NĂNG LƯỢNG AI MIỄN PHÍ
                    </ThemedText>
                    <ThemedText variant="title">Nạp thêm lượt AI hôm nay</ThemedText>
                  </View>
                </View>

                <ThemedText variant="body" color="secondary">
                  {payload.message ??
                    'Bạn đã hết lượt AI miễn phí. Xem 1 quảng cáo ngắn để nhận thêm token dùng ngay trong hôm nay.'}
                </ThemedText>

                <View
                  style={{
                    borderRadius: radius.md,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.surface,
                    padding: space[4],
                    gap: space[1],
                  }}
                >
                  <ThemedText variant="bodyStrong">
                    +{payload.rewardTokensPerView.toLocaleString('vi-VN')} token AI mỗi lượt xem
                  </ThemedText>
                  <ThemedText variant="caption" color="muted">
                    Còn {payload.remainingTodayAds}/{payload.rewardDailyCap} lượt miễn phí hôm nay · Token dùng trong ngày (theo giờ Việt Nam).
                  </ThemedText>
                </View>

                {feedback ? (
                  <View
                    style={{
                      borderRadius: radius.md,
                      backgroundColor: feedback.tone === 'success' ? c.successSoft : c.dangerSoft,
                      padding: space[3],
                    }}
                  >
                    <ThemedText
                      variant="caption"
                      color={feedback.tone === 'success' ? 'success' : 'danger'}
                    >
                      {feedback.text}
                    </ThemedText>
                  </View>
                ) : null}

                <View style={{ gap: space[2] }}>
                  <Button
                    label={
                      busy
                        ? 'Đang mở quảng cáo…'
                        : `Xem quảng cáo nhận +${payload.rewardTokensPerView.toLocaleString('vi-VN')} token`
                    }
                    loading={busy}
                    disabled={busy || payload.remainingTodayAds <= 0}
                    onPress={() => void watchAd()}
                  />
                  {PAYWALL_ENABLED ? (
                    <Button
                      label="Nâng cấp PRO — Học liền mạch không quảng cáo"
                      variant="secondary"
                      disabled={busy}
                      onPress={goUpgrade}
                    />
                  ) : null}
                  <Button label="Để sau" variant="ghost" disabled={busy} onPress={close} />
                </View>
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}
