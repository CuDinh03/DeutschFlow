import { Alert, type AlertButton } from 'react-native'
import { router } from 'expo-router'
import { apiMessage } from '@/lib/api'
import { hasRenewingAiAllowance, usePlanStore } from '@/stores/usePlanStore'
import { isOrgBudgetError, isQuotaExceededError, isTrialExpiredError, quotaExceededMessage } from '@/lib/quota'
import { presentMinorAudioBlocked } from '@/lib/minorAudio'
import { PAYWALL_ENABLED, PRO_UNLOCKED_FREE } from '@/lib/paywall'
import { useAdStore } from '@/stores/useAdStore'
import { isAdEligible, remainingRewardedToday } from '@/lib/ads/adPolicy'
import { presentAiEnergySheet } from '@/lib/ads/aiEnergyPrompt'

/**
 * Central handler for errors from AI calls.
 *
 * When the failure is "AI quota / 7-day trial exhausted", show a message with a path forward
 * (route to the upgrade screen) instead of a dead-end "OK" alert — this is the moment a trial user
 * hits the wall and the single biggest churn/review risk. The upgrade CTA is only offered where a
 * paywall surface exists ({@link PAYWALL_ENABLED}); on iOS without StoreKit live it stays purely
 * informational (App Store 3.1.1 — no steering to an external purchase).
 *
 * Org-budget 429s (kênh pool trung tâm — 2 kênh token 26/07) are a different failure: the fix is
 * the org admin configuring/raising the pool, so the alert carries the server's message and NO
 * upgrade CTA (P0-02 — đừng mời staff mua gói cá nhân cho lỗi ngân sách trung tâm).
 *
 * Hết lượt khi GÓI CÒN HẠN — đang dùng thử (M-8 Đợt 0 17/09, Q1 28/08) hoặc gói trả tiền
 * (quyết định 10/11/2026: ví về 0 giữa kỳ vẫn giữ gói): lượt AI hồi lại ngày mai, người dùng
 * không cần mua gì thêm — alert nói đúng điều đó với một nút "Đã hiểu", không có "Nâng cấp"
 * ({@link hasRenewingAiAllowance}). Trừ khi server nói rõ trial ĐÃ HẾT
 * ({@link isTrialExpiredError}): cache plan trên máy có thể trễ (hết hạn ảo, đối soát bất đồng
 * bộ), lúc đó giữ nguyên đường nâng cấp như cũ.
 *
 * 403 MINOR_AUDIO_BLOCKED (DEC-22, D8 10/09) is checked FIRST and routed to its own sheet
 * (lib/minorAudio.ts): the recording path is closed until the centre records the guardian's
 * consent / the birth date — no plan upgrade can open it, so it must never fall into the quota
 * upsell below, and the generic alert would hide the one thing the learner needs: who to contact.
 *
 * Any other error keeps the caller's existing generic alert.
 */
/** Câu báo hết lượt khi gói còn hạn (trả tiền / dùng thử) — lượt AI tự hồi ngày mai. */
export const RENEWING_QUOTA_MESSAGE = 'Lượt AI hôm nay đã hết. Ngày mai bạn có lượt mới.'

export function handleAiError(error: unknown, fallbackTitle = 'Lỗi'): void {
  if (presentMinorAudioBlocked(error)) return
  if (isOrgBudgetError(error)) {
    const message =
      quotaExceededMessage(error) ??
      'Ngân sách AI của trung tâm đã hết hoặc chưa được cấp. Vui lòng liên hệ quản trị trung tâm.'
    Alert.alert('Ngân sách AI của trung tâm', message)
    return
  }
  if (isQuotaExceededError(error)) {
    // The trial expiry is virtual (reconciled asynchronously), so the locally cached tier can lag —
    // refresh it so PRO-gated surfaces reflect reality on the next render.
    void usePlanStore.getState().fetchPlan()
    if (hasRenewingAiAllowance(usePlanStore.getState().plan) && !isTrialExpiredError(error)) {
      Alert.alert('Hết lượt AI hôm nay', RENEWING_QUOTA_MESSAGE, [{ text: 'Đã hiểu' }])
      return
    }
    // Nhóm DEFAULT hết trial khi server bật Rewarded Ad: mở AiEnergySheet cho xem 1 quảng cáo nhận
    // thêm token AI song song nút Nâng cấp PRO (khi app.ads.enabled=false sẽ tự rơi về Alert cũ).
    const currentPlan = usePlanStore.getState().plan
    const adConfig = useAdStore.getState().config
    const remainingAds = remainingRewardedToday(adConfig)
    if (
      !PRO_UNLOCKED_FREE &&
      adConfig?.enabled &&
      adConfig.eligible &&
      remainingAds > 0 &&
      isAdEligible(currentPlan)
    ) {
      const shown = presentAiEnergySheet({
        placement: 'AI_QUOTA_WALL',
        message: quotaExceededMessage(error) ?? undefined,
        rewardTokensPerView: adConfig.rewardTokensPerView,
        remainingTodayAds: remainingAds,
        rewardDailyCap: adConfig.rewardDailyCap,
        adBonusRemaining: adConfig.adBonusRemaining,
      })
      if (shown) return
    }
    // On the iOS free build there is no purchase path, so the server's message (which may mention the
    // trial / "nâng cấp") is replaced with a neutral fair-use notice — no steering to buy (App Store 2.1(b)).
    const message = PRO_UNLOCKED_FREE
      ? 'Bạn đã dùng hết lượt AI hôm nay, vui lòng thử lại sau.'
      : quotaExceededMessage(error) ?? 'Bạn đã dùng hết lượt AI. Hãy nâng cấp để tiếp tục.'
    const buttons: AlertButton[] = [{ text: 'Để sau', style: 'cancel' }]
    if (PAYWALL_ENABLED) {
      buttons.push({ text: 'Nâng cấp', onPress: () => router.push('/(student)/upgrade') })
    }
    Alert.alert('Hết lượt AI', message, buttons)
    return
  }
  Alert.alert(fallbackTitle, apiMessage(error))
}
