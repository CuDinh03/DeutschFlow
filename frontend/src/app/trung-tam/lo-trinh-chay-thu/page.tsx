import '@/styles/galerie.css'
import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { absoluteUrl } from '@/lib/siteUrl'
import { PublicShell } from '@/components/landing-v2/PublicShell'
import { PrintBrochureButton } from '@/components/landing-v2/PrintBrochureButton'
import { GaBtn } from '@/components/ui-v2/GaBtn'

/**
 * B2B Lead Magnet — Trang tài liệu in/lưu PDF "Lộ trình chạy thử 2 tuần cho trung tâm" (Wave 1, W1-4).
 * Tuân thủ QĐ-QG-28: KHÔNG công khai giá tiền VNĐ B2B (báo giá trong buổi demo 20 phút).
 */

const PATH = '/trung-tam/lo-trinh-chay-thu/'
const TITLE = 'Lộ trình chạy thử 2 tuần cho trung tâm · myDeutschFlow'
const DESCRIPTION =
  'Tài liệu hướng dẫn triển khai 2 tuần chạy thử miễn phí myDeutschFlow cho trung tâm tiếng Đức: mở lớp, nhập danh sách học viên, AI chấm nháp bài viết & luyện nói, giáo viên chốt điểm.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: absoluteUrl(PATH) },
  robots: { index: true, follow: true },
}

const TIMELINE = [
  {
    day: 'Ngày 1 – 2',
    title: 'Thiết lập trung tâm & nhập danh sách lớp',
    items: [
      'Buổi hướng dẫn trực tiếp 20 phút cho quản trị viên và 1–2 giáo viên phụ trách lớp thử nghiệm.',
      'Nhập nhanh danh sách học viên bằng tệp CSV; hệ thống gửi thư mời kích hoạt kèm hướng dẫn cài ứng dụng iPhone hoặc học trên web.',
      'Phân nhóm lớp theo trình độ A1 / A2 / B1 và mục tiêu (luyện thi telc B1 hoặc phỏng vấn nghề).',
    ],
  },
  {
    day: 'Ngày 3 – 7',
    title: 'Tuần 1: Giao bài tập & luyện nói mỗi ngày',
    items: [
      'Giáo viên giao bài viết hoặc chủ đề luyện nói tuần trực tiếp cho cả lớp.',
      'Học viên luyện trên điện thoại hoặc máy tính; hệ thống tự tổng hợp tỷ lệ hoàn thành và cảnh báo học viên bỏ nhịp.',
      'AI chấm nháp bài viết theo tiêu chí ngữ pháp, từ vựng, nội dung, bố cục; giáo viên nghe lại bản ghi âm, chỉnh sửa nhận xét và chốt điểm cuối.',
    ],
  },
  {
    day: 'Ngày 8 – 13',
    title: 'Tuần 2: Thi thử telc B1 & tổng hợp phiếu tiến độ',
    items: [
      'Học viên lớp B1 làm bài thi thử telc B1 mô phỏng 4 kỹ năng; lớp phỏng vấn thực hành đối đáp theo nghề.',
      'Quản trị viên xem báo cáo lớp hàng tuần để thấy rõ nhóm lỗi ngữ pháp lặp lại nhiều nhất của từng lớp.',
      'Xuất phiếu tiến độ học viên (link riêng có mã bảo vệ) khi cần báo cáo cho phụ huynh hoặc đối tác du học nghề.',
    ],
  },
  {
    day: 'Ngày 14',
    title: 'Tổng kết số liệu chạy thử & quyết định triển khai',
    items: [
      'Đánh giá dựa trên số liệu thật của chính lớp bạn: tỷ lệ học viên luyện đều, thời gian chấm bài tiết kiệm được cho giáo viên.',
      'Không ràng buộc gia hạn tự động sau 2 tuần. Nếu phù hợp, hai bên thống nhất quy mô lớp và báo giá trực tiếp.',
    ],
  },
] as const

export default function SchoolPilotBrochurePage() {
  return (
    <PublicShell
      current="centers"
      showLanguage={false}
      stickyCta={false}
      className="ga-scope"
      mainClassName="mx-auto w-full max-w-[920px] px-5 pb-20 pt-8 sm:px-8 md:pt-14"
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/trung-tam/"
          className="inline-flex items-center gap-1.5 text-ga-small font-semibold text-ga-muted hover:text-ga-ink"
        >
          <ArrowLeft size={15} aria-hidden />
          Quay lại trang Cho trung tâm
        </Link>
        <PrintBrochureButton />
      </div>

      <article className="rounded-ga-xl border border-ga-border-strong bg-ga-card p-6 shadow-ga-sm sm:p-10 print:border-0 print:p-0 print:shadow-none">
        <p className="text-ga-eyebrow uppercase text-ga-red">Tài liệu dành cho trung tâm tiếng Đức</p>
        <h1 className="mt-2 font-ga-display text-ga-m-h1-m sm:text-ga-m-h1-t text-ga-ink">
          Lộ trình chạy thử 2 tuần miễn phí với myDeutschFlow
        </h1>
        <p className="mt-3 text-ga-body-lg text-ga-muted">
          Tài liệu tóm tắt quy trình đưa 1–2 lớp thật vào chạy thử trong 14 ngày: không thay giáo viên, giúp học viên luyện nói mỗi ngày và giảm tải khâu chấm nháp bài tập.
        </p>

        <section className="mt-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-ga-md border border-ga-border bg-ga-bg p-4">
            <p className="text-ga-eyebrow uppercase text-ga-muted">Thời gian chạy thử</p>
            <p className="mt-1 font-ga-display text-ga-h2 text-ga-ink">14 ngày miễn phí</p>
            <p className="mt-1 text-ga-caption text-ga-muted">Không thu trước, không tự động gia hạn.</p>
          </div>
          <div className="rounded-ga-md border border-ga-border bg-ga-bg p-4">
            <p className="text-ga-eyebrow uppercase text-ga-muted">Thời gian thiết lập</p>
            <p className="mt-1 font-ga-display text-ga-h2 text-ga-ink">20 phút demo</p>
            <p className="mt-1 text-ga-caption text-ga-muted">Nhập CSV cả lớp, học viên kích hoạt ngay.</p>
          </div>
          <div className="rounded-ga-md border border-ga-border bg-ga-bg p-4">
            <p className="text-ga-eyebrow uppercase text-ga-muted">Dữ liệu &amp; quyền kiểm soát</p>
            <p className="mt-1 font-ga-display text-ga-h2 text-ga-ink">Giáo viên chốt điểm</p>
            <p className="mt-1 text-ga-caption text-ga-muted">AI chỉ chấm nháp; dữ liệu thuộc về trung tâm.</p>
          </div>
        </section>

        <section className="mt-10 space-y-5">
          <h2 className="font-ga-display text-ga-h2 text-ga-ink">Kế hoạch triển khai theo từng giai đoạn</h2>
          {TIMELINE.map((block) => (
            <div key={block.day} className="rounded-ga-lg border border-ga-border bg-ga-bg p-5">
              <p className="text-ga-eyebrow uppercase text-ga-red">{block.day}</p>
              <h3 className="mt-1 text-ga-h3 font-semibold text-ga-ink">{block.title}</h3>
              <ul className="mt-3 space-y-2 text-ga-small text-ga-muted">
                {block.items.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <span aria-hidden className="mt-2 inline-block h-1.5 w-1.5 shrink-0 rounded-ga-pill bg-ga-yellow" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        <section className="mt-10 rounded-ga-lg border border-ga-border-strong bg-ga-surface-2 p-5 sm:p-6">
          <h2 className="text-ga-h3 font-semibold text-ga-ink">Chuẩn bị gì trước buổi demo 20 phút?</h2>
          <ul className="mt-3 space-y-2 text-ga-small text-ga-muted">
            <li>• Chọn 1–2 lớp thử nghiệm (khoảng 10–30 học viên trình độ A1–B1).</li>
            <li>• Danh sách email hoặc họ tên học viên ở dạng bảng CSV/Excel (mẫu tải trực tiếp trong trang quản trị trung tâm).</li>
            <li>• 1 giáo viên phụ trách lớp đồng hành nhận xét bài mẫu trong tuần đầu.</li>
          </ul>
          <div className="mt-5 flex flex-wrap gap-3 print:hidden">
            <GaBtn asChild variant="yellow" size="lg" className="ga-btn-gleam">
              <Link href="/trung-tam/#dat-lich">
                Đặt lịch demo 20 phút <ArrowRight size={15} aria-hidden />
              </Link>
            </GaBtn>
            <PrintBrochureButton />
          </div>
        </section>
      </article>
    </PublicShell>
  )
}
