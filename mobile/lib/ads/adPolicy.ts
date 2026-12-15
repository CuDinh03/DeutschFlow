import { isOrgPlan, isTrialActive, type MyPlan } from '@/stores/usePlanStore'

export interface AdServerConfig {
  enabled: boolean
  eligible: boolean
  interstitialEnabled: boolean
  rewardTokensPerView: number
  rewardDailyCap: number
  rewardUsedToday: number
  adBonusRemaining: number
  interstitialCooldownSec: number
  interstitialDailyCap: number
  iosRewardedUnitId: string
  androidRewardedUnitId: string
  iosInterstitialUnitId: string
  androidInterstitialUnitId: string
}

export interface InterstitialGuardState {
  config: AdServerConfig | null
  plan: MyPlan | null
  isMinor?: boolean
  completedActivitiesInSession: number
  interstitialShownToday: number
  lastInterstitialAtMs: number | null
  lastRewardedAtMs: number | null
}

/** Thời gian miễn Interstitial sau khi người dùng vừa chủ động xem Rewarded Video (10 phút). */
export const REWARDED_GRACE_MS = 10 * 60 * 1000

/**
 * Xác định người dùng có đủ điều kiện hiển thị quảng cáo (Rewarded / Interstitial / Sponsor) hay không.
 *
 * Luật bất biến:
 * - TẮT 100% cho gói trả phí (`PRO`/`ULTRA`), đang Trial 7 ngày, học viên trung tâm (`ORG`), và vị thành niên (`isMinor`).
 * - Chỉ bật khi gói là `FREE`/`DEFAULT` đã hết trial và `plan` đã tải thành công.
 */
export function isAdEligible(
  plan: MyPlan | null | undefined,
  isMinor = false,
  now: Date = new Date(),
): boolean {
  if (!plan || isMinor) return false
  if (isOrgPlan(plan)) return false
  if (isTrialActive(plan, now)) return false
  const tier = (plan.tier ?? '').toUpperCase()
  return tier === 'FREE'
}

/**
 * Kiểm tra có được phép hiện Interstitial tại điểm nghỉ tự nhiên (sau khi xong bài tĩnh) hay không.
 * Hàm thuần — 100% unit-testable bằng Jest.
 */
export function canShowInterstitial(state: InterstitialGuardState, nowMs: number = Date.now()): boolean {
  const { config, plan, isMinor = false } = state
  if (!config || !config.enabled || !config.eligible || !config.interstitialEnabled) return false
  if (!isAdEligible(plan, isMinor, new Date(nowMs))) return false
  // Không hiện Interstitial ở bài hoàn thành đầu tiên trong phiên (warmup grace).
  if (state.completedActivitiesInSession < 2) return false
  // Trần cứng mỗi ngày.
  if (state.interstitialShownToday >= config.interstitialDailyCap) return false
  // Cooldown giữa 2 lần hiện.
  if (state.lastInterstitialAtMs !== null) {
    const cooldownMs = Math.max(60, config.interstitialCooldownSec) * 1000
    if (nowMs - state.lastInterstitialAtMs < cooldownMs) return false
  }
  // Vừa chủ động xem Rewarded Video trong 10 phút gần nhất → miễn Interstitial.
  if (state.lastRewardedAtMs !== null && nowMs - state.lastRewardedAtMs < REWARDED_GRACE_MS) {
    return false
  }
  return true
}

export function remainingRewardedToday(config: AdServerConfig | null): number {
  if (!config || !config.enabled || !config.eligible) return 0
  return Math.max(0, config.rewardDailyCap - config.rewardUsedToday)
}
