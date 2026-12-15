import * as SecureStore from 'expo-secure-store'
import { captureEvent } from './analytics'

/**
 * Mời đánh giá ứng dụng chuẩn Apple App Store Guideline 5.6.1 (Wave 3, A3-2):
 * - TUYỆT ĐỐI không hỏi lọc điểm ("Bạn có thích app không? 1–5 sao") trước khi gọi OS prompt.
 * - Chỉ gọi hộp thoại hệ thống native (`SKStoreReviewController` / Google Play In-App Review)
 *   qua `expo-store-review` sau một khoảnh khắc học tập tích cực (vd: đạt chuỗi >= 3 ngày).
 * - Giới hạn an toàn phía app: tối đa 3 lần trong 365 ngày và cách nhau tối thiểu 60 ngày.
 */

const STORAGE_KEY = 'df.store_review_history_v1'
export const MIN_STREAK_FOR_REVIEW = 3
export const MIN_GAP_MS = 60 * 24 * 60 * 60 * 1000 // 60 ngày
export const YEAR_WINDOW_MS = 365 * 24 * 60 * 60 * 1000
export const MAX_PROMPTS_PER_YEAR = 3

export interface ReviewTriggerContext {
  streakDays: number
  isBlocked?: boolean
}

export function shouldTriggerStoreReview(
  historyTimestamps: number[],
  ctx: ReviewTriggerContext,
  nowMs: number = Date.now(),
): boolean {
  if (ctx.isBlocked) return false
  if (ctx.streakDays < MIN_STREAK_FOR_REVIEW) return false

  const recentYear = historyTimestamps.filter((ts) => Number.isFinite(ts) && nowMs - ts < YEAR_WINDOW_MS)
  if (recentYear.length >= MAX_PROMPTS_PER_YEAR) return false

  const last = recentYear.length > 0 ? Math.max(...recentYear) : null
  if (last !== null && nowMs - last < MIN_GAP_MS) return false

  return true
}

interface NativeStoreReviewModule {
  isAvailableAsync?: () => Promise<boolean>
  requestReview?: () => Promise<void>
}

function loadStoreReviewModule(): NativeStoreReviewModule | null {
  try {
    const name = 'expo-store-review'
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require(name) as NativeStoreReviewModule
  } catch {
    return null
  }
}

async function readHistory(): Promise<number[]> {
  try {
    const raw = await SecureStore.getItemAsync(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((x): x is number => typeof x === 'number') : []
  } catch {
    return []
  }
}

async function saveHistory(timestamps: number[]): Promise<void> {
  try {
    await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(timestamps.slice(-6)))
  } catch {
    /* best-effort */
  }
}

let inFlight = false

export async function maybeRequestStoreReview(ctx: ReviewTriggerContext): Promise<boolean> {
  if (inFlight) return false
  inFlight = true
  try {
    const nowMs = Date.now()
    const history = await readHistory()
    if (!shouldTriggerStoreReview(history, ctx, nowMs)) return false

    const mod = loadStoreReviewModule()
    if (!mod?.isAvailableAsync || !mod.requestReview) return false
    if (!(await mod.isAvailableAsync())) return false

    await mod.requestReview()
    await saveHistory([...history, nowMs])
    captureEvent('store_review_requested', { streakDays: ctx.streakDays })
    return true
  } catch {
    return false
  } finally {
    inFlight = false
  }
}
