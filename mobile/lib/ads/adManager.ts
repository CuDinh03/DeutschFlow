import { Platform } from 'react-native'
import api from '@/lib/api'
import { useAuthStore } from '@/stores/useAuthStore'
import { usePlanStore, type MyPlan } from '@/stores/usePlanStore'
import { useAdStore } from '@/stores/useAdStore'
import { canShowInterstitial, type AdServerConfig } from './adPolicy'
import type { AdRewardPlacement } from './aiEnergyPrompt'

interface AdSessionResponse {
  sessionId: string
  rewardTokens: number
  expiresAtUtc: string
}

interface AdSessionStatusResponse {
  sessionId: string
  status: 'ISSUED' | 'GRANTED' | 'EXPIRED' | 'REJECTED'
  rewardTokens: number
  adBonusRemaining: number
  rewardUsedToday: number
  rewardCapToday: number
}

export type RewardedAdRunResult =
  | { ok: true; rewardTokens: number; adBonusRemaining: number; rewardUsedToday: number }
  | { ok: false; reason: 'DISABLED' | 'SDK_UNAVAILABLE' | 'DISMISSED' | 'TIMEOUT' | 'FAILED'; message: string }

interface NativeGoogleAdsModule {
  TestIds?: { REWARDED?: string; INTERSTITIAL?: string }
  RewardedAdEventType?: { LOADED: string; EARNED_REWARD: string }
  AdEventType?: { CLOSED: string; ERROR: string; LOADED: string }
  RewardedAd?: {
    createForAdRequest: (
      unitId: string,
      options?: {
        requestNonPersonalizedAdsOnly?: boolean
        serverSideVerificationOptions?: { userId?: string; customData?: string }
      },
    ) => {
      addAdEventListener: (event: string, cb: (payload?: unknown) => void) => () => void
      load: () => void
      show: () => Promise<void>
    }
  }
  InterstitialAd?: {
    createForAdRequest: (
      unitId: string,
      options?: { requestNonPersonalizedAdsOnly?: boolean },
    ) => {
      addAdEventListener: (event: string, cb: (payload?: unknown) => void) => () => void
      load: () => void
      show: () => Promise<void>
    }
  }
}

/**
 * Nạp SDK quảng cáo native theo kiểu an toàn (optional):
 * - Bản build OTA chưa gắn `react-native-google-mobile-ads` sẽ trả `null` mà KHÔNG crash runtime hay Jest.
 * - Khi đợt EAS Native Build cài gói `react-native-google-mobile-ads`, adapter tự kích hoạt ngay.
 */
function loadNativeAdsSdk(): NativeGoogleAdsModule | null {
  try {
    // Dùng dynamic require tên động để Metro không bắt buộc module native phải tồn tại ở bản OTA hiện tại.
    const moduleName = 'react-native-google-mobile-ads'
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require(moduleName) as NativeGoogleAdsModule
  } catch {
    return null
  }
}

function resolveRewardedUnitId(config: AdServerConfig, sdk: NativeGoogleAdsModule): string | null {
  if (__DEV__ && sdk.TestIds?.REWARDED) return sdk.TestIds.REWARDED
  const raw = Platform.OS === 'ios' ? config.iosRewardedUnitId : config.androidRewardedUnitId
  return raw?.trim() ? raw.trim() : null
}

function resolveInterstitialUnitId(config: AdServerConfig, sdk: NativeGoogleAdsModule): string | null {
  if (__DEV__ && sdk.TestIds?.INTERSTITIAL) return sdk.TestIds.INTERSTITIAL
  const raw = Platform.OS === 'ios' ? config.iosInterstitialUnitId : config.androidInterstitialUnitId
  return raw?.trim() ? raw.trim() : null
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function pollRewardGrant(sessionId: string): Promise<AdSessionStatusResponse | null> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      const res = await api.get<AdSessionStatusResponse>(`/ads/reward/status/${encodeURIComponent(sessionId)}`)
      if (res.data.status === 'GRANTED') return res.data
      if (res.data.status === 'REJECTED' || res.data.status === 'EXPIRED') return res.data
    } catch {
      /* thử lại vòng kế tiếp */
    }
    await sleep(800)
  }
  return null
}

/**
 * Luồng Rewarded Video chuẩn SSV:
 * 1) Xin session nonce từ backend (`POST /ads/reward/session`).
 * 2) Mở video có gắn `serverSideVerificationOptions: { userId, customData: sessionId }`.
 * 3) Chờ xác nhận cộng ví từ Google SSV (`GET /ads/reward/status/{sessionId}`), sau đó refresh store.
 */
export async function requestRewardedAdTopUp(
  placement: AdRewardPlacement,
  options?: { nonPersonalizedOnly?: boolean },
): Promise<RewardedAdRunResult> {
  const config = useAdStore.getState().config
  if (!config || !config.enabled || !config.eligible) {
    return { ok: false, reason: 'DISABLED', message: 'Lượt xem quảng cáo thưởng hiện chưa mở.' }
  }

  const sdk = loadNativeAdsSdk()
  if (!sdk?.RewardedAd || !sdk.RewardedAdEventType || !sdk.AdEventType) {
    return {
      ok: false,
      reason: 'SDK_UNAVAILABLE',
      message: 'Phiên bản ứng dụng hiện tại chưa hỗ trợ phát video thưởng. Hãy cập nhật bản mới từ App Store.',
    }
  }

  const unitId = resolveRewardedUnitId(config, sdk)
  if (!unitId) {
    return { ok: false, reason: 'DISABLED', message: 'Chưa cấu hình mã quảng cáo cho thiết bị này.' }
  }

  let session: AdSessionResponse
  try {
    const res = await api.post<AdSessionResponse>('/ads/reward/session', {
      placement,
      platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
    })
    session = res.data
  } catch {
    return {
      ok: false,
      reason: 'FAILED',
      message: 'Không tạo được phiên thưởng lúc này. Vui lòng thử lại sau.',
    }
  }

  const userId = useAuthStore.getState().user?.id
  const earned = await new Promise<'EARNED' | 'DISMISSED' | 'ERROR'>((resolve) => {
    let settled = false
    let didEarn = false
    const finish = (outcome: 'EARNED' | 'DISMISSED' | 'ERROR') => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      unsubLoaded()
      unsubEarned()
      unsubClosed()
      unsubError()
      resolve(outcome)
    }

    const ad = sdk.RewardedAd!.createForAdRequest(unitId, {
      requestNonPersonalizedAdsOnly: options?.nonPersonalizedOnly ?? false,
      serverSideVerificationOptions: {
        userId: userId != null ? String(userId) : undefined,
        customData: session.sessionId,
      },
    })

    const unsubLoaded = ad.addAdEventListener(sdk.RewardedAdEventType!.LOADED, () => {
      void ad.show().catch(() => finish('ERROR'))
    })
    const unsubEarned = ad.addAdEventListener(sdk.RewardedAdEventType!.EARNED_REWARD, () => {
      didEarn = true
    })
    const unsubClosed = ad.addAdEventListener(sdk.AdEventType!.CLOSED, () => {
      finish(didEarn ? 'EARNED' : 'DISMISSED')
    })
    const unsubError = ad.addAdEventListener(sdk.AdEventType!.ERROR, () => {
      finish('ERROR')
    })

    const timer = setTimeout(() => finish('ERROR'), 15_000)
    ad.load()
  })

  if (earned === 'DISMISSED') {
    return { ok: false, reason: 'DISMISSED', message: 'Bạn cần xem hết quảng cáo để nhận lượt AI miễn phí.' }
  }
  if (earned === 'ERROR') {
    return { ok: false, reason: 'FAILED', message: 'Chưa tải được quảng cáo lúc này. Vui lòng thử lại sau.' }
  }

  const status = await pollRewardGrant(session.sessionId)
  if (!status || status.status !== 'GRANTED') {
    return {
      ok: false,
      reason: 'TIMEOUT',
      message: 'Hệ thống đang xác nhận lượt thưởng của bạn. Vui lòng kiểm tra lại sau vài giây.',
    }
  }

  useAdStore.getState().recordRewardedGranted(status.adBonusRemaining, status.rewardUsedToday)
  void usePlanStore.getState().fetchPlan()
  return {
    ok: true,
    rewardTokens: status.rewardTokens,
    adBonusRemaining: status.adBonusRemaining,
    rewardUsedToday: status.rewardUsedToday,
  }
}

/**
 * Gọi ở điểm nghỉ tự nhiên sau khi hoàn thành một bài tĩnh (SRS, từ vựng, ngữ pháp, luyện node).
 * Tự kiểm tra đủ 5 điều kiện trong `canShowInterstitial` (warmup, cooldown 15p, cap 3/ngày, miễn 10p sau Rewarded).
 */
export async function maybeShowInterstitialAfterActivity(
  plan: MyPlan | null,
  options?: { isMinor?: boolean; nonPersonalizedOnly?: boolean },
): Promise<boolean> {
  const store = useAdStore.getState()
  store.recordCompletedActivity()

  const latest = useAdStore.getState()
  const allowed = canShowInterstitial({
    config: latest.config,
    plan,
    isMinor: options?.isMinor,
    completedActivitiesInSession: latest.completedActivitiesInSession,
    interstitialShownToday: latest.interstitialShownToday,
    lastInterstitialAtMs: latest.lastInterstitialAtMs,
    lastRewardedAtMs: latest.lastRewardedAtMs,
  })
  if (!allowed || !latest.config) return false

  const sdk = loadNativeAdsSdk()
  if (!sdk?.InterstitialAd || !sdk.AdEventType) return false
  const unitId = resolveInterstitialUnitId(latest.config, sdk)
  if (!unitId) return false

  return new Promise<boolean>((resolve) => {
    let settled = false
    const finish = (shown: boolean) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      unsubLoaded()
      unsubError()
      if (shown) useAdStore.getState().recordInterstitialShown()
      resolve(shown)
    }

    const ad = sdk.InterstitialAd!.createForAdRequest(unitId, {
      requestNonPersonalizedAdsOnly: options?.nonPersonalizedOnly ?? false,
    })
    const unsubLoaded = ad.addAdEventListener(sdk.AdEventType!.LOADED, () => {
      void ad.show().then(() => finish(true)).catch(() => finish(false))
    })
    const unsubError = ad.addAdEventListener(sdk.AdEventType!.ERROR, () => finish(false))
    const timer = setTimeout(() => finish(false), 8_000)
    ad.load()
  })
}
