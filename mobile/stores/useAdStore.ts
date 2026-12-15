import { create } from 'zustand'
import api from '@/lib/api'
import type { AdServerConfig } from '@/lib/ads/adPolicy'

interface AdState {
  config: AdServerConfig | null
  loading: boolean
  completedActivitiesInSession: number
  interstitialShownToday: number
  lastInterstitialAtMs: number | null
  lastRewardedAtMs: number | null
  fetchConfig: () => Promise<void>
  recordCompletedActivity: () => void
  recordInterstitialShown: (atMs?: number) => void
  recordRewardedGranted: (adBonusRemaining: number, rewardUsedToday: number, atMs?: number) => void
  reset: () => void
}

export const useAdStore = create<AdState>((set) => ({
  config: null,
  loading: false,
  completedActivitiesInSession: 0,
  interstitialShownToday: 0,
  lastInterstitialAtMs: null,
  lastRewardedAtMs: null,

  fetchConfig: async () => {
    set({ loading: true })
    try {
      const res = await api.get<AdServerConfig>('/ads/config')
      set({ config: res.data, loading: false })
    } catch {
      set({ loading: false })
    }
  },

  recordCompletedActivity: () =>
    set((s) => ({ completedActivitiesInSession: s.completedActivitiesInSession + 1 })),

  recordInterstitialShown: (atMs = Date.now()) =>
    set((s) => ({
      interstitialShownToday: s.interstitialShownToday + 1,
      lastInterstitialAtMs: atMs,
    })),

  recordRewardedGranted: (adBonusRemaining, rewardUsedToday, atMs = Date.now()) =>
    set((s) => ({
      lastRewardedAtMs: atMs,
      config: s.config ? { ...s.config, adBonusRemaining, rewardUsedToday } : s.config,
    })),

  reset: () =>
    set({
      config: null,
      loading: false,
      completedActivitiesInSession: 0,
      interstitialShownToday: 0,
      lastInterstitialAtMs: null,
      lastRewardedAtMs: null,
    }),
}))
