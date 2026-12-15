import { useEffect, useRef } from 'react'
import * as Notifications from 'expo-notifications'
import * as Device from 'expo-device'
import Constants from 'expo-constants'
import { Platform } from 'react-native'
import { router } from 'expo-router'
import api from '@/lib/api'
import { useAuthStore } from '@/stores/useAuthStore'
import { invalidateMessagingQueries, invalidateNotificationQueries } from '@/lib/queryClient'
import { resolveNotificationRoute } from '@/lib/notificationRoute'

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    // SDK 54 (expo-notifications): `shouldShowAlert` was split into
    // `shouldShowBanner` (heads-up banner) + `shouldShowList` (Notification Center).
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
})

/**
 * Đảm bảo có quyền thông báo để lấy push token.
 *
 * iOS: KHÔNG hỏi ở đây — chỉ đọc quyền hiện có. iOS chỉ cho hiện hộp thoại quyền
 * đúng MỘT lần cho cả vòng đời cài đặt, nên "đốt" nó ở đường khởi động (effect
 * keyed [userId] chạy ngay khi đăng ký/đăng nhập xong) làm hộp thoại bật đè lên
 * bảng câu hỏi onboarding — vô ngữ cảnh, tỉ lệ từ chối cao, và người từ chối thì
 * mất luôn tính năng nhắc học 20:00 vĩnh viễn (QA 2026-08-20, F-14).
 * Nơi hỏi quyền DUY NHẤT trên iOS giờ là sheet nhắc học (lib/studyReminder.ts),
 * đúng theo thiết kế pre-permission của onboarding v1 §7.2. Ai đã cấp quyền từ
 * trước — hoặc vừa cấp qua sheet — vẫn đăng ký token bình thường ở đây.
 *
 * Android: giữ nguyên hỏi lúc khởi động. Android cho hỏi lại nhiều lần và học
 * viên Android đang phụ thuộc push cho chat/chấm bài; siết lại là quyết định
 * riêng, không gộp vào bản vá này.
 */
async function ensureNotificationPermission(): Promise<boolean> {
  const existing = await Notifications.getPermissionsAsync()
  let granted = existing.granted

  if (!granted && Platform.OS === 'android') {
    const asked = await Notifications.requestPermissionsAsync()
    granted = asked.granted
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'MyDeutschFlow',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#F5C842',
    })
  }

  return granted
}

/** Dev-only push diagnostics. `__DEV__` blocks are stripped from production bundles. */
function logPush(message: string, extra?: unknown): void {
  if (__DEV__) console.log(`[push] ${message}`, extra ?? '')
}

async function registerForPushNotifications(): Promise<string | null> {
  if (!(await ensureNotificationPermission())) {
    logPush('skipped: notification permission not granted')
    return null
  }

  // The Expo push token requires a real device (the simulator has no APNs token).
  if (!Device.isDevice) {
    logPush('skipped: not a physical device (simulator has no APNs token)')
    return null
  }

  // projectId is required by SDK 49+. Without it, getExpoPushTokenAsync throws.
  // Fall back gracefully so the rest of the app is unaffected before `eas init`.
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId as string | undefined

  if (!projectId || projectId === 'YOUR_EAS_PROJECT_ID') {
    logPush('skipped: missing/placeholder EAS projectId (run `eas init`)')
    return null
  }

  try {
    const token = await Notifications.getExpoPushTokenAsync({ projectId })
    return token.data
  } catch (error) {
    logPush('getExpoPushTokenAsync failed', error)
    return null
  }
}

/**
 * Lấy push token và gửi lên backend — chỉ khi quyền ĐÃ được cấp (trên iOS hàm này
 * không bao giờ tự bật hộp thoại; xem ensureNotificationPermission).
 *
 * Gọi ở hai chỗ: (1) mỗi lần đăng nhập / đổi tài khoản, để user đã cấp quyền từ
 * trước không mất gì; (2) ngay sau khi user bật nhắc học trên sheet — đó là lúc
 * quyền vừa được cấp, và nếu không gọi lại thì thiết bị phải chờ tới lần đăng
 * nhập kế tiếp mới có token.
 *
 * Không bao giờ throw — hỏng push không được phép làm hỏng app.
 */
export async function registerPushTokenIfGranted(): Promise<boolean> {
  const token = await registerForPushNotifications()
  if (!token) return false
  try {
    await api.post('/profile/me/push-token', { token, platform: Platform.OS })
    logPush('token registered with backend')
    return true
  } catch (error) {
    // non-critical — push token registration failure must not break the app
    logPush('failed to send token to /profile/me/push-token', error)
    return false
  }
}

export function usePushNotifications() {
  // Key registration on the logged-in user's id, NOT a boolean. An Expo push token identifies the
  // DEVICE, so when a DIFFERENT account logs in on this phone the token must be re-registered for
  // them (the backend then strips it off the previous account — otherwise this device keeps getting
  // the previous account's notifications). If we depended on isLoggedIn, an account switch that
  // never dips through a logged-out render (e.g. after a 401-bounce that leaves isLoggedIn=true)
  // stays true→true, the effect never re-fires, and the token is never reassigned. undefined while
  // logged out → the POST is still gated to authenticated sessions.
  const userId = useAuthStore((s) => s.user?.id)
  const notificationListener = useRef<Notifications.EventSubscription | null>(null)
  const responseListener = useRef<Notifications.EventSubscription | null>(null)

  useEffect(() => {
    if (!userId) return
    void registerPushTokenIfGranted()
  }, [userId])

  // Display/routing listeners are auth-independent (tap-routing lands on a screen
  // that itself enforces auth); mount once for the app's lifetime.
  useEffect(() => {
    notificationListener.current = Notifications.addNotificationReceivedListener(() => {
      // Foreground push: the OS badge updates on its own, but the in-app unread
      // badge + inbox are react-query caches — invalidate them so they refetch now
      // instead of waiting for the stale window / a manual pull-to-refresh.
      invalidateNotificationQueries()
      // A NEW_MESSAGE push arrives while the student may be sitting in the chat thread.
      // Refresh the messaging caches too so the incoming message appears live instead of
      // only after leaving and re-opening the thread.
      invalidateMessagingQueries()
    })

    responseListener.current = Notifications.addNotificationResponseReceivedListener((response) => {
      // Tapping a push deep-links to where it belongs (assignment, class, chat, …). The push
      // `data` carries the notification `type` + payload ids (backend pushForNotification). Older
      // pushes without a resolvable route fall back to the inbox.
      invalidateNotificationQueries()
      invalidateMessagingQueries()
      const data = response?.notification?.request?.content?.data as Record<string, unknown> | undefined

      // Tapping a push means the user has seen this notification → mark THIS in-app notification read so
      // the bell badge drops without having to open the inbox and tap the row. The backend carries the
      // notification id in `data.notificationId` (pushForNotification). Fire-and-forget + best-effort: a
      // failure must never block the deep-link below. Older pushes lack the id → skipped (badge unchanged).
      const rawId = data?.notificationId
      const notificationId =
        typeof rawId === 'number' ? rawId
        : typeof rawId === 'string' && /^\d+$/.test(rawId) ? Number(rawId)
        : null
      if (notificationId != null) {
        api
          .post(`/notifications/${notificationId}/read`)
          .then(() => invalidateNotificationQueries())
          .catch((error) => logPush('failed to mark pushed notification read', error))
      }

      const type = typeof data?.type === 'string' ? data.type : ''
      const route = type ? resolveNotificationRoute(type, data ?? null) : null
      router.push(route ?? '/(student)/notifications')
    })

    return () => {
      notificationListener.current?.remove()
      responseListener.current?.remove()
    }
  }, [])
}
