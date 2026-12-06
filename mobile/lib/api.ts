import axios, { isAxiosError, type AxiosError, type AxiosResponse } from 'axios'
import { Platform } from 'react-native'
import { API_BASE_URL } from './constants'
import { getAccessToken, getRefreshToken, setTokens, clearTokens } from './auth'
import { getOrCreateDeviceId } from './deviceId'
import { reportApiError } from './observability'
import { router } from 'expo-router'
import { runCleanupBestEffort } from './bestEffort'
import { isMaintenanceError, maintenanceInfoFromProblem } from './maintenance'
import { useMaintenanceStore } from '@/stores/useMaintenanceStore'
import { queryClient } from './queryClient'

/**
 * Refresh hỏng: đây có phải phiên bị TỪ CHỐI DỨT KHOÁT không, hay chỉ là trục
 * trặc hạ tầng thoáng qua?
 *
 * Quan trọng vì nhánh retry thoáng qua của interceptor CHỈ áp cho GET, còn
 * refresh là POST — nên 502/503 lúc blue-green deploy, timeout hay mất sóng đều
 * rơi vào đúng nhánh catch như refresh token hết hạn thật. Chỉ ca dứt khoát mới
 * được phép xoá trạng thái per-thiết bị và huỷ lịch nhắc 20:00 trong OS; ca
 * thoáng qua chỉ dọn token rồi đá về màn đăng nhập, đăng nhập lại là còn nguyên.
 *
 * Hàm thuần + export để test được mà không phải dựng cả interceptor (interceptor
 * đọc `__DEV__`, thứ jest của repo này không định nghĩa).
 */
export function isSessionDefinitelyOver(err: unknown): boolean {
  if (err instanceof Error && err.message === 'no_refresh_token') return true
  // Server trả 200 nhưng thiếu token — hợp đồng vỡ, coi như phiên kết thúc (giữ token cũ
  // chỉ sinh vòng 401 mới mỗi request).
  if (err instanceof Error && err.message === 'invalid_refresh_response') return true
  if (!isAxiosError(err)) return false
  const st = err.response?.status
  return st === 400 || st === 401 || st === 403
}

export function isAxiosErr(e: unknown): e is AxiosError {
  return axios.isAxiosError(e)
}

/**
 * Lỗi THOÁNG QUA (đáng thử lại): mất mạng / timeout (không có response) hoặc 5xx. 4xx là server từ
 * chối có chủ đích (hết quota, sai định dạng…) → KHÔNG tự thử lại. Dùng cho outbox lượt speaking
 * (MB-3) và song song cách phân loại của chat outbox DM/class.
 */
export function isTransientFailure(err: unknown): boolean {
  if (!isAxiosErr(err)) return false
  const status = err.response?.status
  // Bảo trì CÓ CHỦ ĐÍCH (503 MAINTENANCE): KHÔNG coi là thoáng-qua — outbox speaking/chat
  // và retry refresh sẽ ngừng nện vào server đang nghỉ; màn chặn tự poll mở lại khi xong.
  if (isMaintenanceError(status, err.response?.data, err.response?.headers as Record<string, unknown> | undefined)) {
    return false
  }
  return status == null || status >= 500
}

/**
 * Mã lỗi máy-đọc-được backend gửi trong `extensions.code` của ProblemDetail (AI_BUSY,
 * QUOTA_EXCEEDED, STT_FAILED…). Dùng làm tag telemetry, KHÔNG dùng để hiển thị.
 */
export function apiErrorCode(e: unknown): string | undefined {
  if (!isAxiosErr(e)) return undefined
  const d = e.response?.data
  if (!d || typeof d !== 'object') return undefined
  const code = (d as Record<string, unknown>).code
  return typeof code === 'string' && code.trim() ? code : undefined
}

/**
 * Nhãn status cho telemetry: mã HTTP, hoặc `timeout`/`network` khi không có response — hai ca này
 * chiếm phần lớn sự cố đêm 23/07 nhưng không có mã HTTP nào để đếm.
 */
export function apiStatusLabel(e: unknown): string {
  if (!isAxiosErr(e)) return 'unknown'
  if (e.response) return String(e.response.status)
  if (e.code === 'ECONNABORTED' || e.code === 'ETIMEDOUT' || /timeout/i.test(e.message ?? '')) {
    return 'timeout'
  }
  return 'network'
}

/** `/ai-speaking/sessions/8421/chat` → `/ai-speaking/sessions/{id}/chat` (gộp tag, tránh nổ cardinality). */
export function normalizeEndpoint(url: string | undefined): string {
  if (!url) return 'unknown'
  return url.split('?')[0].replace(/\/\d+/g, '/{id}')
}

/**
 * Thông điệp lỗi để hiển thị cho người dùng.
 *
 * Backend trả RFC-7807 Problem Details, nên câu tiếng Việt nằm ở `detail` — KHÔNG phải `message`.
 * Thứ tự đọc đi từ cụ thể nhất tới chung nhất; `title` là chốt chặn cuối trước lớp phân loại.
 *
 * KHÔNG BAO GIỜ trả về chuỗi kỹ thuật của axios (audit speaking 24/07, R-M1): đêm 23/07 người
 * dùng thấy nguyên văn "Request failed with status code 503" / "timeout of 15000ms exceeded"
 * vì nhánh fallback cũ trả `e.message`. Mọi ca không có body dùng được (timeout, mất mạng,
 * 5xx không body JSON) giờ được phân loại thành câu tiếng Việt thân thiện tại đây — một điểm
 * duy nhất phủ toàn bộ ~79 call-site Alert của app.
 */
export function apiMessage(e: unknown): string {
  if (isAxiosErr(e)) {
    const d = e.response?.data
    if (d && typeof d === 'object') {
      const problem = d as Record<string, unknown>
      for (const key of ['detail', 'message', 'error', 'title'] as const) {
        const value = problem[key]
        if (typeof value === 'string' && value.trim()) return value
      }
    }
    if (e.code === 'ECONNABORTED' || e.code === 'ETIMEDOUT' || /timeout/i.test(e.message ?? '')) {
      return 'Kết nối chậm — máy chủ có thể vẫn đang xử lý. Thử lại sau ít giây.'
    }
    if (!e.response) {
      return 'Mất kết nối mạng. Kiểm tra Wi-Fi/4G rồi thử lại.'
    }
    if (e.response.status >= 500) {
      return 'Hệ thống đang bận, vui lòng thử lại sau ít phút.'
    }
    return 'Yêu cầu không thực hiện được, vui lòng thử lại.'
  }
  // Error tự ném trong app có thể mang mã máy ('no_uri', 'empty'…): không đưa ra giao diện.
  if (e instanceof Error) return isMachineCode(e.message) ? GENERIC_ERROR_MESSAGE : e.message
  return 'Lỗi không xác định'
}

const GENERIC_ERROR_MESSAGE = 'Đã có lỗi xảy ra, vui lòng thử lại.'

/** Chuỗi kiểu mã máy: không dấu cách, chỉ chữ thường không dấu, số, `_`, `-`. */
function isMachineCode(message: string): boolean {
  return /^[a-z0-9_-]+$/.test(message.trim())
}

/**
 * Gửi lỗi API tới Sentry — MỘT chỗ duy nhất phủ toàn bộ call-site, cùng triết lý với `apiMessage`
 * (R-M1 vá một dòng, sạch cả 79 Alert). Rải `captureException` vào từng catch màn hình vừa bỏ sót
 * vừa đếm trùng khi một lỗi đi qua nhiều lớp.
 *
 * Lọc có chủ đích — chỉ báo cáo thứ phản ánh sức khoẻ hệ thống:
 *  • mất mạng / timeout: chiếm phần lớn sự cố đêm 23/07, không có mã HTTP nào để đếm;
 *  • 5xx: lỗi phía server;
 *  • 429: chạm trần quota/rate-limit — cần biết tần suất để chỉnh hạn mức.
 * BỎ QUA 401 (đường refresh token tự xử lý) và 4xx còn lại (server từ chối có chủ đích:
 * sai định dạng, không đủ quyền…) — đưa vào chỉ làm nhiễu tín hiệu.
 */
export function shouldReportApiFailure(error: unknown): boolean {
  if (!isAxiosErr(error)) return false
  const status = error.response?.status
  return status == null || status >= 500 || status === 429
}

function reportApiFailure(error: AxiosError): void {
  if (!shouldReportApiFailure(error)) return

  const status = apiStatusLabel(error)
  reportApiError(error, {
    endpoint: normalizeEndpoint(error.config?.url),
    method: error.config?.method?.toUpperCase() ?? 'UNKNOWN',
    status,
    aiCode: apiErrorCode(error),
    // network/timeout = thiết bị người dùng mất mạng — chuyện thường nhật của mobile, vẫn đếm
    // trên dashboard nhưng KHÔNG réo email high-priority (đêm 03/09: owner tắt wifi thử offline
    // là 7 email liền). 5xx/429 mới là sức khoẻ hệ thống → giữ mức error.
    level: status === 'network' || status === 'timeout' ? 'warning' : 'error',
  })
}

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
})

// Attach access token + platform header
api.interceptors.request.use(async (config) => {
  const token = await getAccessToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  // Backend uses X-Platform to return refreshToken in body instead of HttpOnly cookie.
  // Must be 'ios'/'android' (Platform.OS) — the backend's isMobileRequest() only matches those,
  // otherwise it treats the app as web and withholds the refresh token.
  config.headers['X-Platform'] = Platform.OS
  config.headers['X-Device-Id'] = getOrCreateDeviceId()
  return config
})

// Auto-refresh on 401
type RefreshResponseData = { accessToken?: string; refreshToken?: string | null }
type RefreshResult = { accessToken: string; newRefresh: string }
// Assign synchronously before any await so concurrent 401s share one refresh request.
let refreshPromise: Promise<RefreshResult> | null = null

/**
 * F-15 (soát 02/09): refresh là POST nên không lọt nhánh retry-GET của interceptor —
 * một 502/503/timeout đúng lúc blue-green deploy từng đá thẳng người còn refresh
 * token hợp lệ về màn đăng nhập. Thử lại ĐÚNG MỘT lần, chỉ khi lỗi thoáng qua
 * (không có response hoặc 5xx — isTransientFailure).
 *
 * An toàn với refresh-token rotation: ca xấu nhất là server ĐÃ xử lý lần 1 (đã
 * rotate) nhưng response rớt trên đường về — retry bằng token cũ sẽ bị 401/400,
 * rơi vào catch ngoài và đăng xuất… tức là ĐÚNG hành vi trước bản vá, không tệ hơn;
 * còn mọi ca transient thật (server chưa nhận request) thì lần 2 cứu được phiên.
 */
export const REFRESH_PATH = '/auth/refresh'

async function postRefreshWithOneRetry(refreshToken: string) {
  try {
    return await api.post<RefreshResponseData>(REFRESH_PATH, { refreshToken })
  } catch (err) {
    if (!isTransientFailure(err)) throw err
    await new Promise((resolve) => setTimeout(resolve, 900))
    return api.post<RefreshResponseData>(REFRESH_PATH, { refreshToken })
  }
}

api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    // Dev-only: surface the failing request in the Metro console so screen-level
    // "Không thể tải dữ liệu" errors are diagnosable (method, url, status, body).
    if (__DEV__) {
      const cfg = error.config
      const status = error.response?.status ?? 'NO_RESPONSE'
      const body = error.response?.data ?? error.message
      // eslint-disable-next-line no-console
      console.warn(`[API] ${cfg?.method?.toUpperCase() ?? '?'} ${cfg?.url ?? '?'} → ${status}`, body)
    }

    // Bảo trì hệ thống (thiết kế §8): 503 code=MAINTENANCE, hoặc header X-DF-Maintenance từ nginx
    // tĩnh khi Spring đã chết. Server nghỉ CÓ CHỦ ĐÍCH — bắn tín hiệu vào store (màn chặn hiện
    // ngay) rồi reject LUÔN, TRƯỚC khối transient-retry (khỏi nhân tải lên server đang nghỉ) và
    // trước reportApiFailure (khỏi flood Sentry). Store tự probe /public/system/status để xác nhận
    // và mở lại khi hệ thống sống.
    if (isMaintenanceError(error.response?.status, error.response?.data, error.response?.headers as Record<string, unknown> | undefined)) {
      useMaintenanceStore.getState().signal(maintenanceInfoFromProblem(error.response?.data))
      return Promise.reject(error)
    }

    // MB-4 (audit R-M4): thử lại MỘT lần cho GET idempotent khi lỗi thoáng qua — mất mạng, timeout,
    // hoặc 502/503 lúc backend cold-start / blue-green deploy. CHỈ GET: POST/PATCH có thể tạo bản
    // ghi hoặc trừ quota nên không tự thử lại (tránh double-charge, R-M5). Backoff ngắn cố định.
    const transientCfg = error.config as (typeof error.config & { _transientRetry?: boolean }) | undefined
    const method = transientCfg?.method?.toLowerCase()
    const st = error.response?.status
    const isTransient = !error.response || error.code === 'ECONNABORTED' || st === 502 || st === 503
    if (transientCfg && method === 'get' && isTransient && !transientCfg._transientRetry) {
      transientCfg._transientRetry = true
      await new Promise((resolve) => setTimeout(resolve, 700))
      return api(transientCfg)
    }

    // Báo cáo SAU nhánh retry: một GET hỏng thoáng qua rồi thử lại thành công thì người dùng
    // không thấy lỗi nào — đếm nó vào telemetry sẽ thổi phồng tần suất sự cố. Lượt thử lại nếu
    // hỏng tiếp sẽ quay lại chính interceptor này và được báo cáo đúng một lần.
    reportApiFailure(error)

    const original = error.config as typeof error.config & { _retry?: boolean }
    // Chính lệnh làm mới phiên bị 401 (tài khoản bị khoá/xoá trong lúc access token còn hạn) thì
    // KHÔNG đi tiếp vào nhánh refresh: refreshPromise lúc đó là chính lệnh này, chờ nó là tự chờ
    // mình, cả đăng xuất lẫn mở app đều treo. Trả lỗi về để nhánh catch bên dưới kết thúc phiên.
    if (error.response?.status !== 401 || original?._retry || original?.url === REFRESH_PATH) {
      return Promise.reject(error)
    }
    original._retry = true

    try {
      if (!refreshPromise) {
        refreshPromise = (async (): Promise<RefreshResult> => {
          const refreshToken = await getRefreshToken()
          if (!refreshToken) throw new Error('no_refresh_token')
          const res = await postRefreshWithOneRetry(refreshToken)
          const { accessToken, refreshToken: newRefresh } = res.data
          if (!accessToken || !newRefresh) throw new Error('invalid_refresh_response')
          await setTokens(accessToken, newRefresh)
          return { accessToken, newRefresh }
        })().finally(() => { refreshPromise = null })
      }
      const { accessToken } = await refreshPromise
      original!.headers!.Authorization = `Bearer ${accessToken}`
      return api(original!)
    } catch (refreshErr) {
      refreshPromise = null

      // M2 audit lag 02/09: KHÔNG logout oan vì hạ tầng. postRefreshWithOneRetry đã cứu blip
      // ngắn, nhưng brownout/mất sóng dài hơn hai nhịp vẫn rơi vào catch này — trước đây catch
      // nào cũng clearTokens + đá về login, nghĩa là backend chập chờn nửa phút là cả cohort
      // mobile bị đăng xuất (rồi bão re-login dồn thêm tải đúng lúc yếu nhất). Chỉ khi refresh
      // bị TỪ CHỐI dứt khoát (4xx / không có token) mới kết thúc phiên; lỗi mạng/5xx giữ nguyên
      // token + user, chỉ reject request gốc — màn hiện tại hiện lỗi tải, request kế tiếp sẽ
      // thử refresh lại từ đầu.
      if (!isSessionDefinitelyOver(refreshErr)) {
        return Promise.reject(error)
      }

      await clearTokens()
      // Reset the auth store too, not just the tokens. Otherwise isLoggedIn stays true after the
      // bounce: the app shows an authenticated shell whose every request 401s, and — because the
      // push-token effect keys on the logged-in user id — a re-login by the SAME account would not
      // re-fire. setUser(null) flips isLoggedIn=false so the next login is a real id transition that
      // re-registers this device's push token for whoever logs in.
      //
      // Loaded with a lazy require, NOT a top-level import: statically importing useAuthStore here
      // creates an api ↔ useAuthStore cycle that drags analytics/PostHog into api.ts's module graph,
      // which crashes every jest suite that imports an API wrapper. At runtime (a real 401) the
      // module is already loaded, so require() just returns it.
      // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
      const { useAuthStore } = require('@/stores/useAuthStore') as typeof import('@/stores/useAuthStore')
      useAuthStore.getState().setUser(null)
      // Cache react-query không gắn userId (['dashboard'], ['conversations']…): không xoá thì người
      // đăng nhập kế tiếp trên máy này thấy dữ liệu của người trước cho tới khi refetch xong. Xoá
      // SAU setUser(null) để màn đang mở không refetch bằng token vừa xoá.
      queryClient.clear()
      // Đây là đường kết thúc phiên PHỔ BIẾN HƠN nút "Đăng xuất" (người dùng bỏ
      // app lâu hơn tuổi thọ refresh token), và nó không đi qua useAuthStore.logout()
      // — nên phải tự dọn trạng thái per-thiết bị, kẻo người đã rời đi vẫn bị nhắc
      // học 20:00 và tài khoản kế tiếp thừa hưởng mục tiêu/tour/checklist của họ.
      // KHÔNG gọi logout(): nó POST /auth/logout bằng token vừa xoá → 401 → quay
      // lại chính interceptor này.
      //
      // Tới được đây nghĩa là phiên đã bị từ chối DỨT KHOÁT (guard transient ở đầu catch đã
      // reject sớm mọi ca hạ tầng) — nên luôn dọn trạng thái per-thiết bị, không cần rào thêm.
      // Lazy require vì cùng lý do với useAuthStore ở trên: import tĩnh
      // deviceSessionState kéo studyReminder → analytics vào module graph của api.ts.
      // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
      const { clearDeviceSessionState } =
        require('@/lib/deviceSessionState') as typeof import('@/lib/deviceSessionState')
      // Hỏng HAY treo đều không được chặn router.replace bên dưới — kẹt ở màn
      // đã-đăng-nhập với token đã xoá còn tệ hơn là bỏ dở việc dọn.
      await runCleanupBestEffort(clearDeviceSessionState)
      router.replace('/(auth)/login')
      return Promise.reject(error)
    }
  }
)

export default api
