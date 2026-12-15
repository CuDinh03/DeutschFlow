/**
 * Ánh xạ đường dẫn Universal Links từ web (`https://mydeutschflow.com/...`) sang route nội bộ
 * Expo Router của ứng dụng iOS (Wave 3, A3-1 — khớp `frontend/public/.well-known/apple-app-site-association`).
 *
 * Hàm thuần — 100% unit-testable bằng Jest.
 */
export function resolveUniversalLinkPath(rawPath: string | null | undefined): string {
  if (!rawPath) return '/'

  let pathname = rawPath.trim()
  let search = ''

  // Tách URL đầy đủ (https://mydeutschflow.com/...) hoặc custom scheme (deutschflow://...)
  try {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(pathname)) {
      const parsed = new URL(pathname)
      pathname = parsed.pathname || '/'
      search = parsed.search || ''
    } else {
      const qIdx = pathname.indexOf('?')
      if (qIdx >= 0) {
        search = pathname.slice(qIdx)
        pathname = pathname.slice(0, qIdx)
      }
    }
  } catch {
    return '/'
  }

  if (!pathname.startsWith('/')) pathname = `/${pathname}`
  // Đã là route nội bộ của Expo Router → giữ nguyên
  if (pathname.startsWith('/(student)') || pathname.startsWith('/(auth)')) {
    return `${pathname}${search}`
  }

  // Chuẩn hoá bỏ trailing slash và tiền tố ngôn ngữ công khai /en, /de
  let clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  if (clean === '/en' || clean === '/de') clean = '/'
  else if (clean.startsWith('/en/') || clean.startsWith('/de/')) clean = clean.slice(3)

  if (clean === '/phong-van' || clean.startsWith('/phong-van/')) {
    const code = clean.slice('/phong-van'.length).replace(/^\/+/, '').split('/')[0]
    return code ? `/(student)/speaking?occupation=${encodeURIComponent(code)}` : '/(student)/speaking'
  }
  if (clean === '/luyen-thi' || clean.startsWith('/luyen-thi/')) {
    return '/(student)/exam'
  }
  if (clean === '/cam-nang' || clean.startsWith('/cam-nang/') || clean === '/tra-tu') {
    return '/(student)/guide'
  }
  if (clean === '/chi-phi') {
    return '/(student)/upgrade'
  }
  if (clean === '/v2/onboarding') {
    return `/(auth)/onboarding${search}`
  }
  if (clean === '/v2/activate' || clean === '/v2/login') {
    return '/(auth)/login'
  }
  if (clean === '/v2/register') {
    return '/(auth)/register'
  }

  return `${pathname}${search}`
}
