import * as React from 'react'
import type { Metadata } from 'next'
import { NextIntlClientProvider } from 'next-intl'
import { getLocale } from 'next-intl/server'
import { GaShell } from '@/components/ui-v2'
import { RoleAreaGuard } from '../RoleAreaGuard'
import { messagesForV2Areas } from '@/i18n/pickV2Messages'
import { OrgLicenseProvider } from '../OrgLicenseGate'

export const metadata: Metadata = {
  title: 'Trung tâm · myDeutschFlow',
  robots: { index: false, follow: false },
}

/**
 * /v2/org — organization role shell (sidebar + teal roleAccent via data-role).
 * W2: provider i18n riêng của khu — chỉ base + chrome + org (xem pickV2Messages).
 * Gói 2 (D5/E1): OrgLicenseProvider nạp trạng thái giấy phép MỘT lần cho cả khu, dựng băng chỉ-đọc
 * và cấp `OrgWriteGate` cho các trang. Nó bọc `children` chứ KHÔNG thay thế — đường đọc phải sống.
 */
export default async function V2OrgLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale()
  const messages = await messagesForV2Areas('org')
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <RoleAreaGuard area="org">
        <GaShell role="org">
          <OrgLicenseProvider>{children}</OrgLicenseProvider>
        </GaShell>
      </RoleAreaGuard>
    </NextIntlClientProvider>
  )
}
