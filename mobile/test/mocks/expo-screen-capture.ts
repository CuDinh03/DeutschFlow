export const isAvailableAsync = jest.fn(async () => true)
export const preventScreenCaptureAsync = jest.fn(async (_key?: string) => undefined)
export const allowScreenCaptureAsync = jest.fn(async (_key?: string) => undefined)
export const enableAppSwitcherProtectionAsync = jest.fn(async (_intensity?: number) => undefined)
export const disableAppSwitcherProtectionAsync = jest.fn(async () => undefined)
export const addScreenshotListener = jest.fn((_listener: () => void) => ({
  remove: jest.fn(),
}))
export const removeScreenshotListener = jest.fn()
export const usePreventScreenCapture = jest.fn()
export const useScreenshotListener = jest.fn()
