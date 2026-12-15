import '@/styles/galerie.css'
import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { GUIDE_ARTICLES } from '@/data/camNang'
import { absoluteUrl } from '@/lib/siteUrl'
import { ogImage } from '@/lib/ogImage'
import { breadcrumbStructuredData } from '@/lib/homeStructuredData'
import { PublicShell } from '@/components/landing-v2/PublicShell'
import { AppStoreQrBox } from '@/components/landing-v2/AppStoreQr'
import { START_HREF } from '@/components/landing-v2/links'
import { GaBtn } from '@/components/ui-v2/GaBtn'
import {
  PublicVocabFinder,
  detectArticle,
  type PublicVocabEntry,
} from '@/components/marketing/PublicVocabFinder'

/**
 * Trang tra cứu nhanh mạo từ `der / die / das` & từ vựng nghề công khai (`/tra-tu/` — Wave 1, W1-3b).
 * Dữ liệu lấy 100% từ kho từ vựng đã duyệt trong `@/data/camNang`, không gọi AI (0đ COGS).
 */

const PATH = '/tra-tu/'
const TITLE = 'Tra cứu mạo từ der/die/das & từ vựng nghề · myDeutschFlow'
const DESCRIPTION =
  'Tra nhanh mạo từ der, die, das và từ vựng tiếng Đức chuyên ngành phỏng vấn (đầu bếp, trợ lý y khoa MFA, phục vụ bàn, lễ tân khách sạn, vận hành máy, thợ làm bánh). Có chế độ tự nhẩm miễn phí.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: absoluteUrl(PATH) },
  robots: { index: true, follow: true },
  openGraph: {
    type: 'website',
    title: TITLE,
    description: DESCRIPTION,
    locale: 'vi_VN',
    url: absoluteUrl(PATH),
    siteName: 'myDeutschFlow',
    images: [ogImage('phong-van', 'vi', TITLE)],
  },
}

const YellowSq = ({ dark = false }: { dark?: boolean }) => (
  <span className={`inline-block h-[7px] w-[7px] shrink-0 ${dark ? 'bg-ga-ink' : 'bg-ga-yellow'}`} />
)

export default function PublicVocabPage() {
  const entries: PublicVocabEntry[] = GUIDE_ARTICLES.flatMap((article) =>
    article.vocab.map((v, idx) => ({
      id: `${article.slug}-${idx}`,
      de: v.de,
      vi: v.vi,
      article: detectArticle(v.de),
      occupationCode: article.occupationCode,
      occupationLabel: article.crumb,
      guideSlug: article.slug,
    })),
  )

  const occupations = GUIDE_ARTICLES.map((a) => ({ code: a.occupationCode, label: a.crumb }))
  const crumbLd = breadcrumbStructuredData([
    ['Trang chủ', '/'],
    ['Tra từ vựng nghề', PATH],
  ])

  return (
    <PublicShell
      current="guide"
      showLanguage={false}
      stickyCta="b2c"
      className="ga-scope"
      mainClassName="mx-auto w-full max-w-[1240px] px-5 pb-20 pt-8 sm:px-8 md:pt-14 lg:px-[60px]"
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(crumbLd).replace(/</g, '\\u003c') }}
      />

      <div className="max-w-[820px]">
        <div className="mb-4 inline-flex items-center gap-2 rounded-ga-pill border border-ga-border bg-ga-card px-3.5 py-1.5 text-ga-eyebrow uppercase text-ga-ink shadow-ga-sm">
          <YellowSq />
          Công cụ miễn phí · Mạo từ der / die / das
        </div>
        <h1 className="font-ga-display text-ga-m-h1-m sm:text-ga-m-h1-t lg:text-ga-m-h1 text-ga-ink">
          Tra cứu mạo từ <em className="ga-hero-mark italic">der / die / das</em> và từ vựng phỏng vấn theo nghề
        </h1>
        <p className="mt-4 text-ga-m-lead text-ga-muted">
          Tổng hợp từ vựng cốt lõi hay dùng nhất khi phỏng vấn xin việc và học nghề tại Đức. Lọc nhanh theo mạo từ, chọn nghề của bạn và bật chế độ tự nhẩm để ôn trước buổi nói.
        </p>
      </div>

      <div className="mt-8">
        <PublicVocabFinder entries={entries} occupations={occupations} />
      </div>

      <div className="mt-12 grid gap-5 lg:grid-cols-2">
        <section className="flex flex-col justify-between rounded-ga-xl bg-ga-ink p-6 text-ga-bg shadow-ga-md sm:p-7">
          <div>
            <p className="text-ga-eyebrow uppercase text-ga-yellow">Luyện phản xạ nói thực tế</p>
            <h2 className="mt-2 font-ga-display text-ga-h1-m text-ga-bg">
              Thuộc từ vựng rồi, thử đặt câu trả lời phỏng vấn với AI.
            </h2>
            <p className="mt-2 text-ga-small text-ga-subtle">
              Dùng thử 7 ngày miễn phí, không cần thanh toán trước và không tự động trừ tiền.
            </p>
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <GaBtn asChild variant="yellow" size="lg" className="ga-btn-gleam">
              <Link href={START_HREF}>
                <YellowSq dark />
                Học thử miễn phí
                <ArrowRight size={15} aria-hidden />
              </Link>
            </GaBtn>
            <GaBtn asChild variant="ghost" size="lg" className="border-ga-subtle text-ga-bg hover:text-ga-yellow">
              <Link href="/free-grade/">Chấm thử bài viết</Link>
            </GaBtn>
          </div>
        </section>

        <AppStoreQrBox
          placement="free_grade_result"
          title="Ôn từ vựng lặp lại ngắt quãng trên iPhone"
          description="Quét mã QR bằng iPhone để tải ứng dụng myDeutschFlow, lưu từ và luyện phát âm hằng ngày."
        />
      </div>
    </PublicShell>
  )
}
