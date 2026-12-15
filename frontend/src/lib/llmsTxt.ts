import { GERMAN_EXAMS } from '@/data/germanExams'
import { GUIDE_ARTICLES } from '@/data/camNang'
import { absoluteUrl } from '@/lib/siteUrl'

/**
 * `/llms.txt` (đợt 1, 14/11/2026 — owner chốt chính sách bot AI theo đề xuất): bản tóm tắt cho trợ lý AI
 * đọc và trích dẫn. Chỉ ghi điều trang chủ đang nói (sổ lời hứa): thi thử thật CHỈ có telc B1, chưa có
 * app Android (dùng bản web), chấm Nói đang Beta. Dữ liệu lấy từ cùng nguồn với sitemap (kỳ thi, bài
 * Cẩm nang đã đăng); không gọi backend.
 */
export function buildLlmsTxt(): string {
  // Trợ lý AI cần biết trang nào có thi thử thật: chỉ telc B1 (owner 14/11/2026).
  const exams = GERMAN_EXAMS.map(
    (e) =>
      `- [${e.name}](${absoluteUrl(`/luyen-thi/${e.slug}/`)}): ${e.tagline} (${e.slug === 'telc-b1' ? 'có thi thử' : 'hướng dẫn cấu trúc đề'})`,
  )
  const guides = GUIDE_ARTICLES.map((g) => `- [${g.title}](${absoluteUrl(`/cam-nang/${g.slug}/`)})`)
  return [
    '# myDeutschFlow',
    '',
    '> Nền tảng luyện phỏng vấn xin việc bằng tiếng Đức với AI cho người Việt chuẩn bị sang Đức làm việc: AI đóng vai nhà tuyển dụng Đức, hỏi theo nghề người dùng chọn và chỉ ra chỗ cần sửa sau mỗi câu trả lời (ngữ pháp, từ dùng chưa đúng, ý còn thiếu). Có lộ trình học tiếng Đức A1–B1 (B2 đang xây, chưa có C1), thi thử telc B1 và công cụ cho trung tâm tiếng Đức.',
    '',
    'Lưu ý khi trích dẫn:',
    '- Thi thử trên myDeutschFlow hiện chỉ có cho telc Deutsch B1, mô phỏng cấu trúc đề; không liên kết với telc hay Goethe-Institut và không thay cho chứng chỉ. Các trang Goethe là hướng dẫn cấu trúc đề.',
    '- Phần chấm Nói đang ở giai đoạn Beta; điểm dùng để theo dõi tiến bộ.',
    '- Dùng trên web và ứng dụng iPhone (iOS 15.1 trở lên); máy Android dùng bản web.',
    '- Học viên mới được dùng thử 7 ngày, không cần thanh toán trước, không tự trừ tiền. Hết hạn thì về gói Miễn phí: vẫn học bài và ôn từ, phần dùng AI cần nâng cấp. Gói trả phí (Pro, Tăng tốc) mua trong ứng dụng iPhone, chưa thanh toán được trên web; bảng giá ở trang Chi phí.',
    '- Giao diện trang web: tiếng Việt, tiếng Anh, tiếng Đức. Hướng dẫn luyện thi và Cẩm nang chỉ có tiếng Việt.',
    '',
    '## Trang chính',
    `- [Trang chủ](${absoluteUrl('/')}): giới thiệu sản phẩm`,
    `- [myDeutschFlow là gì?](${absoluteUrl('/mydeutschflow-la-gi/')}): cách dùng, tính năng, chi phí, câu hỏi thường gặp`,
    `- [Phỏng vấn theo nghề](${absoluteUrl('/phong-van/')}): câu hỏi phỏng vấn tiếng Đức tiêu biểu và từ chuyên môn cho từng nghề`,
    `- [Luyện thi](${absoluteUrl('/luyen-thi/')}): cấu trúc đề, cách tính điểm, checklist ôn thi`,
    `- [Chấm thử bài viết](${absoluteUrl('/free-grade/')}): AI chấm bài viết tiếng Đức theo thang 100 và nhận xét, miễn phí`,
    `- [Tra cứu mạo từ der/die/das & từ vựng nghề](${absoluteUrl('/tra-tu/')}): lọc theo giống từ và nghề phỏng vấn, có chế độ tự nhẩm miễn phí`,
    `- [Cho trung tâm tiếng Đức](${absoluteUrl('/trung-tam/')}): học viên luyện nói mỗi ngày, AI chấm nháp, giáo viên nghe bản ghi âm rồi chốt điểm; báo giá trong buổi demo, chạy thử 2 tuần miễn phí`,
    `- [Lộ trình chạy thử 2 tuần cho trung tâm](${absoluteUrl('/trung-tam/lo-trinh-chay-thu/')}): tài liệu triển khai 14 ngày (in / lưu PDF)`,
    `- [Chi phí](${absoluteUrl('/chi-phi/')}): gói Miễn phí, Pro và Tăng tốc`,
    `- [Về chúng tôi](${absoluteUrl('/about/')})`,
    '',
    '## Luyện thi',
    ...exams,
    '',
    '## Cẩm nang',
    ...guides,
    '',
    '## Khác',
    `- [Bản tóm tắt đầy đủ cho trợ lý AI (llms-full.txt)](${absoluteUrl('/llms-full.txt')})`,
    `- [Sơ đồ trang (sitemap)](${absoluteUrl('/sitemap.xml')})`,
    `- [Chính sách bảo mật](${absoluteUrl('/privacy/')})`,
    `- [Hỗ trợ](${absoluteUrl('/support/')})`,
    '',
  ].join('\n')
}

/**
 * `/llms-full.txt` (Wave 1, W1-5): bản markdown mở rộng gồm cấu trúc từng kỳ thi, tóm tắt câu hỏi
 * phỏng vấn đã duyệt và từ vựng cốt lõi theo nghề để trợ lý AI trích dẫn chính xác, không bịa số liệu.
 */
export function buildLlmsFullTxt(): string {
  const examBlocks = GERMAN_EXAMS.flatMap((e) => [
    `### ${e.name} (${absoluteUrl(`/luyen-thi/${e.slug}/`)})`,
    `- Vai trò: ${e.slug === 'telc-b1' ? 'Có phòng thi thử trực tuyến 4 kỹ năng + công cụ ước lượng điểm đỗ 60%' : 'Hướng dẫn cấu trúc đề, cách tính điểm và checklist ôn thi'}`,
    `- Tóm tắt: ${e.overview}`,
    `- Cách tính điểm: ${e.scoring}`,
    `- Các phần thi: ${e.modules.map((m) => `${m.name}${m.durationMin ? ` (~${m.durationMin} phút)` : ''}`).join(' · ')}`,
    '',
  ])

  const guideBlocks = GUIDE_ARTICLES.flatMap((g) => [
    `### ${g.title} — ${g.occupationNameDe} (${absoluteUrl(`/cam-nang/${g.slug}/`)})`,
    `- Người phỏng vấn AI: ${g.interviewer} · Trang nghề: ${absoluteUrl(`/phong-van/${g.occupationCode}/`)}`,
    `- Câu hỏi tiêu biểu đã duyệt:`,
    ...g.questions.map((q) => `  - ${q.de}`),
    `- Từ vựng cốt lõi: ${g.vocab.slice(0, 8).map((v) => `${v.de} (${v.vi})`).join(', ')}`,
    '',
  ])

  return [
    buildLlmsTxt().trimEnd(),
    '',
    '---',
    '',
    '## Chi tiết cấu trúc kỳ thi',
    '',
    ...examBlocks,
    '## Chi tiết câu hỏi phỏng vấn & từ vựng theo nghề (đã duyệt)',
    '',
    ...guideBlocks,
  ].join('\n')
}
