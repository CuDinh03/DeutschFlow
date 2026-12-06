import api from '@/lib/api'
import type { AuthSession } from '@/lib/mfaApi'

export type DeviceOtpChallenge = {
  deviceVerificationRequired: true
  challengeToken: string
  emailHint: string
  trustedDeviceLimit: number
}

export function isDeviceOtpChallenge(data: unknown): data is DeviceOtpChallenge {
  return (
    Boolean(data) &&
    typeof data === 'object' &&
    (data as { deviceVerificationRequired?: unknown }).deviceVerificationRequired === true &&
    typeof (data as { challengeToken?: unknown }).challengeToken === 'string'
  )
}

export const deviceOtpApi = {
  verify: (challengeToken: string, code: string) =>
    api.post<AuthSession>('/auth/device/verify', { challengeToken, code }).then((r) => r.data),

  resend: (challengeToken: string) =>
    api.post<void>('/auth/device/resend', { challengeToken }),
}
