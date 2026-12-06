import { useEffect } from 'react'
import { Alert, AppState, Platform } from 'react-native'
import * as ScreenCapture from 'expo-screen-capture'

const GLOBAL_CAPTURE_KEY = 'df-global'

/**
 * Chỉ mở chụp/quay màn hình cho Owner:
 * - Tài khoản vai trò `ADMIN`, HOẶC
 * - Bản chạy phát triển cục bộ (`__DEV__`) khi Owner chủ động đặt `EXPO_PUBLIC_OWNER_ALLOW_CAPTURE=1` để chụp ảnh Simulator.
 */
export function isOwnerCaptureBypass(role?: string | null): boolean {
  if (String(role ?? '').trim().toUpperCase() === 'ADMIN') return true
  const isDev = typeof __DEV__ !== 'undefined' && __DEV__
  if (isDev && process.env.EXPO_PUBLIC_OWNER_ALLOW_CAPTURE === '1') return true
  return false
}

/**
 * Đồng bộ cờ bảo vệ chụp/quay màn hình mức hệ điều hành (Android `FLAG_SECURE` + iOS secure layer & App Switcher blur).
 */
export async function syncGlobalScreenProtection(ownerBypass: boolean): Promise<void> {
  try {
    const available = await ScreenCapture.isAvailableAsync()
    if (!available) return

    if (ownerBypass) {
      await ScreenCapture.allowScreenCaptureAsync(GLOBAL_CAPTURE_KEY)
      if (Platform.OS === 'ios') {
        await ScreenCapture.disableAppSwitcherProtectionAsync()
      }
      return
    }

    await ScreenCapture.preventScreenCaptureAsync(GLOBAL_CAPTURE_KEY)
    if (Platform.OS === 'ios') {
      await ScreenCapture.enableAppSwitcherProtectionAsync(0.85)
    }
  } catch {
    // Bỏ qua trên thiết bị/môi trường không hỗ trợ module native.
  }
}

/**
 * Khoá chụp và quay màn hình cho một màn cụ thể theo `key` riêng (phòng thủ nhiều lớp cho phòng thi).
 */
export function usePreventScreenCapture(key = 'df-screen', ownerBypass = false): void {
  useEffect(() => {
    if (ownerBypass) {
      void ScreenCapture.allowScreenCaptureAsync(key).catch(() => undefined)
      return
    }
    void ScreenCapture.preventScreenCaptureAsync(key).catch(() => undefined)
    return () => {
      void ScreenCapture.allowScreenCaptureAsync(key).catch(() => undefined)
    }
  }, [key, ownerBypass])
}

/**
 * Lắng nghe thao tác chụp màn hình và hiện cảnh báo bản quyền đề thi (trừ Owner).
 */
export function useScreenshotAlert(ownerBypass = false): void {
  useEffect(() => {
    if (ownerBypass) return
    let lastAlertAt = 0
    let sub: { remove: () => void } | null = null
    try {
      sub = ScreenCapture.addScreenshotListener(() => {
        const now = Date.now()
        if (now - lastAlertAt < 2500) return
        lastAlertAt = now
        Alert.alert(
          'Nội dung được bảo vệ',
          'Đề thi và học liệu trên myDeutschFlow không cho phép chụp hoặc quay màn hình.',
        )
      })
    } catch {
      sub = null
    }
    return () => {
      sub?.remove()
    }
  }, [ownerBypass])
}

/**
 * Báo `onChange(true)` khi ứng dụng rời trạng thái `active` (`inactive` / `background`) để dựng màn che
 * không cho ảnh chụp App Switcher lưu lại nội dung đề thi.
 */
export function useAppBackgrounded(onChange: (hidden: boolean) => void): void {
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      onChange(state !== 'active')
    })
    return () => sub.remove()
  }, [onChange])
}
