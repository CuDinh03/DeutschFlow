import { resolveUniversalLinkPath } from '@/lib/universalLinkRoute'

/**
 * Expo Router v6 native intent hook: viết lại Universal Links từ `https://mydeutschflow.com/...`
 * thành màn hình tương ứng bên trong ứng dụng trước khi router điều hướng.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return resolveUniversalLinkPath(path)
}
