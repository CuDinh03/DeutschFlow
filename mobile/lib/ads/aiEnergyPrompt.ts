// Cầu nối thuần mở AiEnergySheet từ mọi chỗ bắt lỗi 429 (upsell.ts) hoặc nút nạp trên Trang chủ,
// cùng kiến trúc với lib/minorAudio.ts để tách biệt UI Modal (mount 1 lần ở app/_layout.tsx) khỏi
// logic gọi API/store và giữ unit test thuần dễ kiểm thử.

export type AdRewardPlacement = 'AI_QUOTA_WALL' | 'HOME_TOPUP' | 'SINGLE_PASS' | 'STREAK_FREEZE'

export interface AiEnergyPromptPayload {
  placement: AdRewardPlacement
  message?: string
  rewardTokensPerView: number
  remainingTodayAds: number
  rewardDailyCap: number
  adBonusRemaining: number
}

export type AiEnergyPresenter = (payload: AiEnergyPromptPayload) => void

let presenter: AiEnergyPresenter | null = null

export function registerAiEnergyPresenter(fn: AiEnergyPresenter | null): void {
  presenter = fn
}

export function presentAiEnergySheet(payload: AiEnergyPromptPayload): boolean {
  if (!presenter) return false
  presenter(payload)
  return true
}
