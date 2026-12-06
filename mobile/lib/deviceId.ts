import * as SecureStore from 'expo-secure-store'
import * as Crypto from 'expo-crypto'

const DEVICE_ID_KEY = 'df_persistent_device_id'
let cachedDeviceId: string | null = null

/**
 * Định danh thiết bị bền vững trên Keychain/Keystore (giữ nguyên qua các lần đăng xuất để học viên
 * đăng nhập lại trên chính điện thoại của mình không bị tính thêm slot trong trần 3 thiết bị / 30 ngày).
 */
export function getOrCreateDeviceId(): string {
  if (cachedDeviceId) return cachedDeviceId
  try {
    const existing = SecureStore.getItem(DEVICE_ID_KEY)
    if (existing && /^[A-Za-z0-9._-]{8,64}$/.test(existing)) {
      cachedDeviceId = existing
      return existing
    }
    const generated = `mob_${Crypto.randomUUID().replace(/-/g, '')}`
    SecureStore.setItem(DEVICE_ID_KEY, generated)
    cachedDeviceId = generated
    return generated
  } catch {
    if (!cachedDeviceId) {
      cachedDeviceId = `mob_${Math.random().toString(36).slice(2, 14)}${Date.now().toString(36)}`
    }
    return cachedDeviceId
  }
}
