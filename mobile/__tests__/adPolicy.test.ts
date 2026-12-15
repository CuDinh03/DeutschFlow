import {
  canShowInterstitial,
  isAdEligible,
  remainingRewardedToday,
  REWARDED_GRACE_MS,
  type AdServerConfig,
} from '@/lib/ads/adPolicy'
import type { MyPlan } from '@/stores/usePlanStore'

const BASE_CONFIG: AdServerConfig = {
  enabled: true,
  eligible: true,
  interstitialEnabled: true,
  rewardTokensPerView: 8000,
  rewardDailyCap: 5,
  rewardUsedToday: 1,
  adBonusRemaining: 8000,
  interstitialCooldownSec: 900,
  interstitialDailyCap: 3,
  iosRewardedUnitId: 'ca-app-pub-test/r',
  androidRewardedUnitId: 'ca-app-pub-test/r',
  iosInterstitialUnitId: 'ca-app-pub-test/i',
  androidInterstitialUnitId: 'ca-app-pub-test/i',
}

const FREE_PLAN: MyPlan = { planCode: 'DEFAULT', tier: 'FREE', isTrial: false, source: 'WEB' }
const NOW = new Date('2026-12-15T12:00:00Z')

describe('adPolicy — Eligibility & Frequency Cap', () => {
  it('chỉ bật quảng cáo cho B2C FREE đã hết trial, tắt hoàn toàn cho PRO / ULTRA / TRIAL / ORG / Minor', () => {
    expect(isAdEligible(FREE_PLAN, false, NOW)).toBe(true)
    expect(isAdEligible(FREE_PLAN, true, NOW)).toBe(false)
    expect(isAdEligible(null, false, NOW)).toBe(false)

    expect(isAdEligible({ planCode: 'PRO', tier: 'PRO', isTrial: false, source: 'APPLE' }, false, NOW)).toBe(false)
    expect(isAdEligible({ planCode: 'ULTRA', tier: 'ULTRA', isTrial: false, source: 'APPLE' }, false, NOW)).toBe(false)
    expect(
      isAdEligible(
        { planCode: 'PRO', tier: 'PRO', isTrial: true, trialEndsAt: '2026-12-20T00:00:00Z', source: 'WEB' },
        false,
        NOW,
      ),
    ).toBe(false)
    expect(isAdEligible({ planCode: 'DEFAULT', tier: 'FREE', isTrial: false, source: 'ORG', orgName: 'TT A' }, false, NOW)).toBe(
      false,
    )
  })

  it('canShowInterstitial áp dụng đủ warmup grace, cooldown 15 phút, daily cap 3 và miễn sau Rewarded Video', () => {
    const nowMs = NOW.getTime()
    // Warmup: bài đầu tiên trong phiên → không hiện
    expect(
      canShowInterstitial(
        {
          config: BASE_CONFIG,
          plan: FREE_PLAN,
          completedActivitiesInSession: 1,
          interstitialShownToday: 0,
          lastInterstitialAtMs: null,
          lastRewardedAtMs: null,
        },
        nowMs,
      ),
    ).toBe(false)

    // Đủ điều kiện từ bài thứ 2
    expect(
      canShowInterstitial(
        {
          config: BASE_CONFIG,
          plan: FREE_PLAN,
          completedActivitiesInSession: 2,
          interstitialShownToday: 0,
          lastInterstitialAtMs: null,
          lastRewardedAtMs: null,
        },
        nowMs,
      ),
    ).toBe(true)

    // Đang trong cooldown 15 phút → chặn
    expect(
      canShowInterstitial(
        {
          config: BASE_CONFIG,
          plan: FREE_PLAN,
          completedActivitiesInSession: 3,
          interstitialShownToday: 1,
          lastInterstitialAtMs: nowMs - 5 * 60 * 1000,
          lastRewardedAtMs: null,
        },
        nowMs,
      ),
    ).toBe(false)

    // Vừa xem Rewarded Video 5 phút trước → miễn Interstitial
    expect(
      canShowInterstitial(
        {
          config: BASE_CONFIG,
          plan: FREE_PLAN,
          completedActivitiesInSession: 3,
          interstitialShownToday: 0,
          lastInterstitialAtMs: null,
          lastRewardedAtMs: nowMs - (REWARDED_GRACE_MS - 60_000),
        },
        nowMs,
      ),
    ).toBe(false)

    // Chạm trần 3 lần/ngày → chặn
    expect(
      canShowInterstitial(
        {
          config: BASE_CONFIG,
          plan: FREE_PLAN,
          completedActivitiesInSession: 5,
          interstitialShownToday: 3,
          lastInterstitialAtMs: nowMs - 3600_000,
          lastRewardedAtMs: null,
        },
        nowMs,
      ),
    ).toBe(false)
  })

  it('remainingRewardedToday tính đúng số lượt còn lại và trả 0 khi kill-switch tắt', () => {
    expect(remainingRewardedToday(BASE_CONFIG)).toBe(4)
    expect(remainingRewardedToday({ ...BASE_CONFIG, enabled: false })).toBe(0)
  })
})
