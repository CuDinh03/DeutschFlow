import * as ScreenCapture from 'expo-screen-capture'
import { isOwnerCaptureBypass, syncGlobalScreenProtection } from '@/lib/screenProtection'

describe('screenProtection — khoá chụp/quay màn hình Mobile & ngoại lệ duy nhất cho Owner', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    delete process.env.EXPO_PUBLIC_OWNER_ALLOW_CAPTURE
  })

  it('chỉ mở bypass cho vai trò ADMIN, học viên và khách đều bị khoá', () => {
    expect(isOwnerCaptureBypass('ADMIN')).toBe(true)
    expect(isOwnerCaptureBypass('STUDENT')).toBe(false)
    expect(isOwnerCaptureBypass('TEACHER')).toBe(false)
    expect(isOwnerCaptureBypass(null)).toBe(false)
  })

  it('syncGlobalScreenProtection(false) bật preventScreenCaptureAsync và iOS App Switcher blur', async () => {
    await syncGlobalScreenProtection(false)

    expect(ScreenCapture.preventScreenCaptureAsync).toHaveBeenCalledWith('df-global')
    expect(ScreenCapture.enableAppSwitcherProtectionAsync).toHaveBeenCalledWith(0.85)
    expect(ScreenCapture.allowScreenCaptureAsync).not.toHaveBeenCalled()
  })

  it('syncGlobalScreenProtection(true) mở khoá cho Owner để làm việc và kiểm thử', async () => {
    await syncGlobalScreenProtection(true)

    expect(ScreenCapture.allowScreenCaptureAsync).toHaveBeenCalledWith('df-global')
    expect(ScreenCapture.disableAppSwitcherProtectionAsync).toHaveBeenCalled()
    expect(ScreenCapture.preventScreenCaptureAsync).not.toHaveBeenCalled()
  })
})
