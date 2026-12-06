// Màn chắn bảo vệ nội dung toàn ứng dụng Mobile (S13 + Chống chụp/quay toàn diện).
// - Đồng bộ khoá chụp/quay mức hệ điều hành (`expo-screen-capture`: Android `FLAG_SECURE` + iOS secure layer).
// - Dựng màn che đặc (brand-locked) ngay khi `AppState !== 'active'` để ảnh chụp đa nhiệm (App Switcher)
//   không bao giờ lưu lại nội dung đề thi hay học liệu.
// - Tự động mở khoá duy nhất cho Owner (`ADMIN` hoặc cờ Simulator `EXPO_PUBLIC_OWNER_ALLOW_CAPTURE=1` trong `__DEV__`).

import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { GaGlyph } from '@/components/ui'
import { fonts } from '@/lib/theme/tokens'
import { useAuthStore } from '@/stores/useAuthStore'
import {
  isOwnerCaptureBypass,
  syncGlobalScreenProtection,
  useAppBackgrounded,
  useScreenshotAlert,
} from '@/lib/screenProtection'

const INK = '#171615'
const PAPER = '#FAF9F6'
const GOLD_SOFT = '#FFF1BF'
const MUTED = '#6E6A63'
const LINE = '#E6E0D6'

export function AppPrivacyShield() {
  const role = useAuthStore((s) => s.user?.role)
  const ownerBypass = isOwnerCaptureBypass(role)
  const [backgrounded, setBackgrounded] = useState(false)

  useEffect(() => {
    void syncGlobalScreenProtection(ownerBypass)
  }, [ownerBypass])

  useScreenshotAlert(ownerBypass)
  useAppBackgrounded(setBackgrounded)

  if (ownerBypass || !backgrounded) return null

  return (
    <View style={styles.root} pointerEvents="none" testID="app-privacy-shield">
      <View style={styles.card}>
        <View style={styles.iconCircle}>
          <GaGlyph name="khoa" size={28} />
        </View>
        <Text style={styles.title} selectable={false}>
          myDeutschFlow
        </Text>
        <Text style={styles.subtitle} selectable={false}>
          Nội dung đề thi và học liệu đang được bảo vệ
        </Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 950,
    backgroundColor: PAPER,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: LINE,
    paddingVertical: 28,
    paddingHorizontal: 24,
    alignItems: 'center',
    gap: 10,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: GOLD_SOFT,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    fontFamily: fonts.displayBold,
    fontSize: 22,
    lineHeight: 28,
    color: INK,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fonts.bodyRegular,
    fontSize: 14,
    lineHeight: 20,
    color: MUTED,
    textAlign: 'center',
  },
})
