/**
 * Cẩm nang — trang nội dung theo từ khoá (đợt D, kế hoạch cải thiện trang chủ 08/11/2026). Chỉ tiếng
 * Việt. Thứ tự dự kiến: bếp → điều dưỡng (chờ bộ Pflege được duyệt) → Goethe B1 → telc B1 → Ausbildung,
 * mỗi tháng 2 bài.
 *
 * Luật nội dung (sổ lời hứa): câu hỏi phỏng vấn chỉ lấy từ bộ câu hỏi ĐÃ DUYỆT của sản phẩm (chép
 * nguyên văn), câu trả lời mẫu ghi rõ là minh hoạ; không đưa con số, mức lương hay quy định visa chưa
 * kiểm chứng.
 */

export interface GuideQuestion {
  de: string
  vi: string
  tip: string
  /** Câu trả lời mẫu — minh hoạ, không phải đáp án duy nhất. */
  sample: string
}

export interface GuideArticle {
  slug: string
  title: string
  description: string
  h1: string
  lead: string
  /** YYYY-MM-DD — ngày đăng lần đầu, không đổi. */
  published: string
  /**
   * YYYY-MM-DD — ngày sửa NỘI DUNG thật (thêm/bớt mục, đổi dữ kiện, nguồn, câu tiếng Đức). Chỉ đổi
   * title/meta hay sửa chính tả thì giữ nguyên. Thiếu thì bằng `published` (xem `guideUpdated`).
   */
  updated?: string
  /** Mã nghề để dẫn sang trang nghề và mở buổi luyện đúng nghề. */
  occupationCode: string
  occupationNameDe: string
  /** Tên ngắn ở đường dẫn (breadcrumb), vd "Nghề bếp". */
  crumb: string
  /** Tiêu đề mục từ vựng, vd "Từ vựng trong bếp nên thuộc". */
  vocabTitle: string
  interviewer: string
  intro: string
  questions: GuideQuestion[]
  vocab: { de: string; vi: string }[]
  mistakes: { wrong: string; right: string; why: string }[]
  practice: string
  faqs: { q: string; a: string }[]
}

export const GUIDE_ARTICLES: GuideArticle[] = [
  {
    slug: 'phong-van-tieng-duc-nghe-bep',
    // Đợt 0 (18/11/2026): tách khỏi cụm "phỏng vấn tiếng Đức nghề bếp" mà trang nghề `/phong-van/koch/`
    // giữ — bài Cẩm nang giữ "cách trả lời + mẫu câu + từ vựng". Slug giữ nguyên (đã đăng).
    title: 'Cách trả lời phỏng vấn tiếng Đức nghề bếp',
    description:
      'Cách trả lời phỏng vấn tiếng Đức nghề bếp (Koch/Köchin): câu hỏi tiêu biểu, mẫu câu, từ vựng trong bếp và lỗi hay gặp. Luyện nói thử với người phỏng vấn AI.',
    h1: 'Trả lời phỏng vấn tiếng Đức nghề bếp: mẫu câu, từ vựng và lỗi hay gặp',
    lead:
      'Dành cho người chuẩn bị phỏng vấn vị trí Koch/Köchin (đầu bếp) ở Đức, dù đi theo diện học nghề (Ausbildung) hay đã có kinh nghiệm. Ba câu hỏi dưới đây lấy nguyên văn từ bộ câu hỏi nghề bếp mà người phỏng vấn trên myDeutschFlow dùng.',
    published: '2026-11-08',
    updated: '2026-11-18',
    occupationCode: 'koch',
    occupationNameDe: 'Koch/Köchin',
    crumb: 'Nghề bếp',
    vocabTitle: 'Từ vựng trong bếp nên thuộc',
    interviewer: 'Klaus',
    intro:
      'Trong buổi luyện nghề bếp, câu hỏi thường xoay quanh ba chủ đề: bạn là ai và đã làm gì trong bếp, bạn xử lý vệ sinh an toàn thực phẩm thế nào, và bạn giữ nhịp ra sao lúc đông khách. Người phỏng vấn muốn nghe ví dụ cụ thể, không chỉ một danh sách kỹ năng.',
    questions: [
      {
        de: 'Bitte stellen Sie sich kurz vor: Werdegang, relevante Erfahrung für Koch/Köchin, und Ihr nächster Schritt.',
        vi: 'Mời bạn giới thiệu ngắn về bản thân: quá trình học tập và làm việc, kinh nghiệm liên quan đến vị trí Koch/Köchin, và bước tiếp theo bạn hướng tới.',
        tip: 'Trả lời trong khoảng một phút, theo thứ tự: bạn là ai, đã học hoặc làm gì trong bếp (vị trí, loại nhà hàng, bao lâu), rồi bước tiếp theo — ví dụ bắt đầu Ausbildung hoặc làm ở bếp một nhà hàng ở Đức.',
        sample:
          'Ich heiße Minh und komme aus Hanoi. Ich habe drei Jahre in einem Restaurant gearbeitet, zuletzt in der warmen Küche. Jetzt möchte ich in Deutschland als Koch arbeiten und mich weiterentwickeln.',
      },
      {
        de: 'Nennen Sie einen HACCP-/Hygiene-Vorfall in der Küche und Ihre sofortigen Maßnahmen.',
        vi: 'Hãy kể một sự cố HACCP/vệ sinh trong bếp và những việc bạn làm ngay lập tức.',
        tip: 'Kể theo trình tự tình huống → việc bạn làm → kết quả. Chọn một sự cố có thật và nhỏ (phòng lạnh lên quá nhiệt độ cho phép, nguyên liệu hết hạn). Nói rõ bạn tách hàng ra, báo bếp trưởng và ghi vào sổ kiểm tra.',
        sample:
          'Einmal war die Temperatur im Kühlraum zu hoch. Ich habe die Ware sofort aussortiert, den Küchenchef informiert und alles im HACCP-Protokoll dokumentiert.',
      },
      {
        de: 'Wie organisieren Sie die Station in der Rush Hour für Koch/Köchin? Konkretes Beispiel.',
        vi: 'Vào giờ cao điểm, bạn sắp xếp khu vực làm việc của mình thế nào? Hãy kể một ví dụ cụ thể.',
        tip: 'Nói về khâu chuẩn bị trước giờ phục vụ (Mise en place), thứ tự làm món theo phiếu, và cách phối hợp với các vị trí khác. Một ví dụ có con số của chính bạn (số suất, số món) làm câu trả lời đáng tin hơn.',
        sample:
          'Vor dem Service bereite ich meine Mise en place vollständig vor. In der Rush Hour arbeite ich die Bons der Reihe nach ab und spreche mich mit dem Pass ab.',
      },
    ],
    vocab: [
      { de: 'der Koch / die Köchin', vi: 'đầu bếp' },
      { de: 'der Küchenchef / die Küchenchefin', vi: 'bếp trưởng' },
      { de: 'der Posten, die Station', vi: 'vị trí, khu vực làm việc trong bếp' },
      { de: 'die Mise en place', vi: 'khâu chuẩn bị nguyên liệu, dụng cụ trước giờ phục vụ' },
      { de: 'der Service', vi: 'giờ phục vụ khách' },
      { de: 'der Bon', vi: 'phiếu gọi món' },
      { de: 'der Pass', vi: 'quầy ra món' },
      { de: 'die Hygiene', vi: 'vệ sinh' },
      { de: 'das HACCP-Protokoll', vi: 'sổ ghi kiểm soát an toàn thực phẩm' },
      { de: 'der Kühlraum', vi: 'phòng lạnh' },
      { de: 'die Schicht', vi: 'ca làm' },
      { de: 'der Dienstplan', vi: 'lịch làm việc' },
      { de: 'die Allergene', vi: 'chất gây dị ứng' },
    ],
    mistakes: [
      {
        wrong: 'Letztes Jahr ich habe in einem Restaurant gearbeitet.',
        right: 'Letztes Jahr habe ich in einem Restaurant gearbeitet.',
        why: 'Câu mở đầu bằng trạng từ thời gian thì động từ chia đứng ở vị trí thứ hai, chủ ngữ lùi ra sau.',
      },
      {
        wrong: 'Ich habe nach Deutschland gekommen.',
        right: 'Ich bin nach Deutschland gekommen.',
        why: 'Động từ chỉ sự di chuyển như kommen, fahren, fliegen dùng sein ở thì hoàn thành.',
      },
      {
        wrong: 'Ich möchte als Koch arbeiten, weil ich habe Erfahrung.',
        right: 'Ich möchte als Koch arbeiten, weil ich Erfahrung habe.',
        why: 'Trong câu phụ bắt đầu bằng weil, dass, wenn, động từ chia đứng cuối câu.',
      },
      {
        wrong: 'Ich bin ein Koch.',
        right: 'Ich bin Koch.',
        why: 'Khi nói nghề của mình, tiếng Đức thường không dùng mạo từ.',
      },
    ],
    practice:
      'Trên myDeutschFlow, Klaus là người phỏng vấn nghề bếp. Klaus hỏi bạn bằng giọng nói những câu cùng chủ đề như trên, có khi hỏi thêm câu khác hoặc hỏi theo cách khác. Bạn trả lời bằng tiếng Đức. Cuối buổi, bạn nhận báo cáo chấm từng phần: câu bạn đã nói, câu nên nói và bài luyện tiếp theo.',
    faqs: [
      {
        q: 'Phỏng vấn nghề bếp ở Đức cần trình độ tiếng Đức nào?',
        a: 'Tuỳ chương trình học nghề và tuỳ nhà tuyển dụng, mỗi nơi đặt yêu cầu riêng. Hãy đọc kỹ thông báo tuyển hoặc hỏi trực tiếp nơi bạn ứng tuyển.',
      },
      {
        q: 'Luyện phỏng vấn nghề bếp trên myDeutschFlow có mất phí không?',
        a: 'Bạn được dùng thử 7 ngày khi đăng ký, không cần thanh toán trước và không tự trừ tiền. Sau đó, muốn luyện tiếp với AI thì cần gói Pro (xem trang Chi phí).',
      },
      {
        q: 'Sau buổi luyện tôi nhận được gì?',
        a: 'Một báo cáo chấm từng phần của buổi, trích lại câu bạn đã nói, đưa câu nên nói và gợi ý bài luyện tiếp theo.',
      },
    ],
  },
  {
    slug: 'phong-van-tro-ly-y-khoa-mfa',
    title: 'Cách trả lời phỏng vấn trợ lý y khoa (MFA)',
    description:
      'Mẫu câu trả lời phỏng vấn tiếng Đức nghề trợ lý y khoa (MFA): sắp xếp lịch hẹn, tiếp nhận bệnh nhân, bảo mật hồ sơ, từ vựng phòng khám và lỗi hay gặp.',
    h1: 'Trả lời phỏng vấn tiếng Đức nghề trợ lý y khoa (MFA): mẫu câu và từ vựng',
    lead:
      'Dành cho ứng viên chuẩn bị phỏng vấn vị trí Medizinische/r Fachangestellte/r (trợ lý y khoa tại phòng khám ở Đức). Ba câu hỏi dưới đây chép nguyên văn từ bộ câu hỏi của Sarah trên myDeutschFlow.',
    published: '2026-12-15',
    occupationCode: 'mfa',
    occupationNameDe: 'Medizinische/r Fachangestellte/r',
    crumb: 'Trợ lý y khoa (MFA)',
    vocabTitle: 'Từ vựng phòng khám MFA nên thuộc',
    interviewer: 'Sarah',
    intro:
      'Khi phỏng vấn vị trí trợ lý y khoa tại phòng khám ở Đức, nhà tuyển dụng thường chú ý cách bạn giữ bình tĩnh lúc đông bệnh nhân, cách ghi chép hồ sơ chính xác và ý thức tuân thủ bảo mật dữ liệu y tế (Datenschutz). Câu trả lời thuyết phục nhất luôn gắn với một tình huống thực tế bạn từng xử lý.',
    questions: [
      {
        de: 'Bitte stellen Sie sich kurz vor: Werdegang, relevante Erfahrung für Medizinische/r Fachangestellte/r, und Ihr nächster Schritt.',
        vi: 'Mời bạn giới thiệu ngắn về bản thân: quá trình học tập và làm việc, kinh nghiệm liên quan đến vị trí Medizinische/r Fachangestellte/r, và bước tiếp theo bạn hướng tới.',
        tip: 'Nêu ngắn gọn nền tảng học tập hoặc thực tập y tế của bạn, những việc bạn quen làm (tiếp đón bệnh nhân, đo sinh hiệu, hỗ trợ hồ sơ) và mục tiêu làm việc hoặc học nghề MFA tại Đức.',
        sample:
          'Ich heiße Linh und komme aus Da Nang. Ich habe eine Ausbildung im Gesundheitsbereich abgeschlossen und zwei Jahre in einer Klinik Patienten betreut. Mein nächster Schritt ist eine Ausbildung als Medizinische Fachangestellte in Deutschland.',
      },
      {
        de: 'Wie organisieren Sie Termine und Patientenaufnahme unter Zeitdruck? Ein Beispiel aus der Praxis.',
        vi: 'Bạn sắp xếp lịch hẹn và tiếp nhận bệnh nhân thế nào khi áp lực thời gian cao? Hãy nêu một ví dụ thực tế.',
        tip: 'Trả lời theo 3 bước: phân loại mức độ khẩn cấp (Notfall), thông báo minh bạch thời gian chờ cho bệnh nhân, và cập nhật lịch rõ ràng trên phần mềm quản lý phòng khám.',
        sample:
          'Wenn das Wartezimmer voll ist, prüfe ich zuerst, ob ein akuter Notfall vorliegt. Ich informiere die Patienten freundlich über die Wartezeit und trage alle Änderungen sofort in den Terminkalender ein.',
      },
      {
        de: 'Wie dokumentieren Sie Befunde und Datenschutz im Alltag? Nennen Sie System und einen Ablauf.',
        vi: 'Bạn ghi chép kết quả khám và giữ bảo mật dữ liệu hằng ngày thế nào? Hãy nêu hệ thống và một quy trình cụ thể.',
        tip: 'Nhắc tới việc khóa màn hình khi rời quầy, không đọc thông tin bệnh nhân quá to ở khu vực chờ và kiểm tra đối chiếu họ tên – ngày sinh trước khi lưu hồ sơ.',
        sample:
          'Ich dokumentiere Befunde direkt in der elektronischen Patientenakte und prüfe vorher Name und Geburtsdatum. Wenn ich den Arbeitsplatz verlasse, sperre ich sofort den Bildschirm, um den Datenschutz zu sichern.',
      },
    ],
    vocab: [
      { de: 'die Arztpraxis', vi: 'phòng khám bác sĩ' },
      { de: 'die Patientenaufnahme', vi: 'tiếp nhận bệnh nhân' },
      { de: 'das Wartezimmer', vi: 'phòng chờ' },
      { de: 'der Terminkalender', vi: 'lịch hẹn khám' },
      { de: 'der Befund', vi: 'kết quả thăm khám / chẩn đoán' },
      { de: 'die Patientenakte', vi: 'hồ sơ bệnh nhân' },
      { de: 'der Datenschutz', vi: 'bảo mật dữ liệu' },
      { de: 'die Schweigepflicht', vi: 'nghĩa vụ giữ bí mật y khoa' },
      { de: 'der Notfall', vi: 'ca cấp cứu / khẩn cấp' },
      { de: 'die Blutabnahme', vi: 'lấy máu xét nghiệm' },
      { de: 'die Krankenversicherungskarte', vi: 'thẻ bảo hiểm y tế' },
      { de: 'das Rezept', vi: 'đơn thuốc' },
    ],
    mistakes: [
      {
        wrong: 'Ich arbeite mit Patienten sehr gern, weil es macht mir Spaß.',
        right: 'Ich arbeite sehr gern mit Patienten, weil es mir Spaß macht.',
        why: 'Sau liên từ weil, động từ chia phải đứng cuối mệnh đề phụ.',
      },
      {
        wrong: 'Ich habe die Patientin geholfen.',
        right: 'Ich habe der Patientin geholfen.',
        why: 'Động từ helfen đi với cách 3 (Dativ): die Patientin đổi thành der Patientin.',
      },
      {
        wrong: 'Der Datenschutz ist sehr wichtig für den Krankenhaus.',
        right: 'Der Datenschutz ist sehr wichtig für das Krankenhaus.',
        why: 'Krankenhaus là danh từ giống trung (das), nên sau giới từ für (Akkusativ) vẫn giữ das.',
      },
    ],
    practice:
      'Trên myDeutschFlow, Sarah đóng vai người phỏng vấn cho nhóm nghề trợ lý y khoa và lễ tân phòng khám. Bạn trả lời trực tiếp bằng giọng nói tiếng Đức và nhận báo cáo phân tích lỗi ngữ pháp, từ dùng chưa tự nhiên và gợi ý câu trả lời rõ ý hơn.',
    faqs: [
      {
        q: 'Chưa từng làm phòng khám ở Đức có luyện phỏng vấn MFA được không?',
        a: 'Được. Bạn có thể kể kinh nghiệm thực tập, chăm sóc bệnh nhân hoặc kỹ năng tổ chức lịch hẹn của mình ở Việt Nam, miễn trình bày mạch lạc theo tình huống cụ thể.',
      },
      {
        q: 'Luyện phỏng vấn MFA trên myDeutschFlow tính phí thế nào?',
        a: 'Tài khoản mới được dùng thử 7 ngày miễn phí, không cần thanh toán trước và không tự trừ tiền. Hết hạn tài khoản tự về gói Miễn phí; muốn luyện tiếp với AI bạn xem các gói ở trang Chi phí.',
      },
      {
        q: 'Báo cáo sau buổi luyện có chỉ ra lỗi mạo từ và ngữ pháp không?',
        a: 'Có. Cuối buổi bạn nhận nhận xét chi tiết kèm câu bạn đã nói và cách diễn đạt tự nhiên hơn bằng tiếng Đức.',
      },
    ],
  },
  {
    slug: 'phong-van-nghe-phuc-vu-ban-kellner',
    title: 'Cách trả lời phỏng vấn nghề phục vụ bàn',
    description:
      'Cách trả lời phỏng vấn tiếng Đức nghề phục vụ bàn (Kellner/in): xử lý khách không hài lòng theo mẫu STAR, phối hợp giờ cao điểm, từ vựng nhà hàng và lỗi hay gặp.',
    h1: 'Trả lời phỏng vấn tiếng Đức nghề phục vụ bàn (Kellner/in): mẫu câu và từ vựng',
    lead:
      'Dành cho người chuẩn bị phỏng vấn vị trí Kellner/in (nhân viên phục vụ bàn) tại nhà hàng, quán ăn hoặc khách sạn ở Đức. Ba câu hỏi dưới đây lấy nguyên văn từ bộ câu hỏi của Niklas trên myDeutschFlow.',
    published: '2026-12-15',
    occupationCode: 'kellner',
    occupationNameDe: 'Kellner/in',
    crumb: 'Phục vụ bàn (Kellner)',
    vocabTitle: 'Từ vựng nhà hàng phục vụ bàn nên thuộc',
    interviewer: 'Niklas',
    intro:
      'Phỏng vấn nghề phục vụ bàn tại Đức đề cao thái độ lịch sự, khả năng lắng nghe khách và cách bạn giữ nhịp với bếp khi nhà hàng kín bàn. Kể lại một tình huống thật theo cấu trúc STAR (tình huống – nhiệm vụ – hành động – kết quả) giúp câu trả lời ngắn gọn và đáng tin hơn.',
    questions: [
      {
        de: 'Bitte stellen Sie sich kurz vor: Werdegang, relevante Erfahrung für Kellner/in, und Ihr nächster Schritt.',
        vi: 'Mời bạn giới thiệu ngắn về bản thân: quá trình học tập và làm việc, kinh nghiệm liên quan đến vị trí Kellner/in, và bước tiếp theo bạn hướng tới.',
        tip: 'Nêu rõ loại hình nhà hàng hoặc quán cà phê bạn từng phục vụ, những khâu bạn làm vững (đón khách, nhận đơn, lên món, thanh toán) và bước tiếp theo tại Đức.',
        sample:
          'Ich heiße Nam und komme aus Ho-Chi-Minh-Stadt. Ich habe zwei Jahre als Kellner in einem Hotelrestaurant gearbeitet und sowohl À-la-carte-Service als auch Frühstücksservice übernommen. Jetzt möchte ich meine Erfahrung in Deutschland einsetzen.',
      },
      {
        de: 'Wie behandeln Sie einen unzufriedenen Gast? STAR-Beispiel für Kellner/in.',
        vi: 'Bạn xử lý thế nào khi gặp một vị khách không hài lòng? Hãy nêu ví dụ STAR cho vị trí Kellner/in.',
        tip: 'Nhấn mạnh 4 ý: giữ bình tĩnh lắng nghe không ngắt lời, xin lỗi chân thành, đưa giải pháp ngay (đổi món / báo quản lý), và quay lại kiểm tra xem khách đã hài lòng chưa.',
        sample:
          'Ein Gast hat einmal ein falsches Gericht bekommen und war verärgert. Ich habe mich sofort entschuldigt, die Küche informiert und ihm das richtige Gericht schnell gebracht. Danach habe ich kurz nachgefragt, ob alles in Ordnung ist, und der Gast war zufrieden.',
      },
      {
        de: 'Beschreiben Sie einen Abend mit hohem Gästeaufkommen — Priorisierung und Team.',
        vi: 'Hãy mô tả một buổi tối rất đông khách — cách bạn sắp xếp thứ tự ưu tiên và phối hợp với đồng đội.',
        tip: 'Nói rõ việc bạn ưu tiên trước (đón khách mới, phục vụ đồ uống sớm, dọn bàn xoay vòng) và cách giao tiếp ngắn gọn với bếp hoặc đồng nghiệp cùng khu vực.',
        sample:
          'An einem Samstagabend waren alle Tische besetzt. Ich habe zuerst die Getränke aufgenommen, damit die Gäste nicht warten mussten, und mich laufend mit meinen Kollegen und der Küche abgesprochen. Durch klare Aufgabenverteilung blieb der Service ruhig.',
      },
    ],
    vocab: [
      { de: 'der Gast / die Gäste', vi: 'vị khách / các vị khách' },
      { de: 'die Bestellung', vi: 'đơn gọi món' },
      { de: 'die Speisekarte', vi: 'thực đơn' },
      { de: 'die Rechnung', vi: 'hóa đơn thanh toán' },
      { de: 'das Trinkgeld', vi: 'tiền boa' },
      { de: 'das Tablett', vi: 'khay bưng đồ' },
      { de: 'die Reservierung', vi: 'đặt bàn trước' },
      { de: 'der Tischservice', vi: 'phục vụ tại bàn' },
      { de: 'die Beschwerde', vi: 'lời phàn nàn của khách' },
      { de: 'der Schichtleiter', vi: 'trưởng ca' },
      { de: 'das Besteck', vi: 'bộ dao muỗng nĩa' },
      { de: 'die Getränkekarte', vi: 'thực đơn đồ uống' },
    ],
    mistakes: [
      {
        wrong: 'Ich frage den Gast, was möchte er trinken.',
        right: 'Ich frage den Gast, was er trinken möchte.',
        why: 'Trong câu hỏi gián tiếp bắt đầu bằng was, động từ chia đứng cuối câu.',
      },
      {
        wrong: 'Ich habe mich bei dem Gast für das Fehler entschuldigt.',
        right: 'Ich habe mich bei dem Gast für den Fehler entschuldigt.',
        why: 'Danh từ Fehler mang giống đực (der Fehler), sau giới từ für (Akkusativ) chuyển thành den Fehler.',
      },
      {
        wrong: 'Gestern ich habe am Abend gearbeitet.',
        right: 'Gestern habe ich am Abend gearbeitet.',
        why: 'Đặt trạng từ chỉ thời gian lên đầu câu thì động từ chia vẫn đứng vị trí thứ hai.',
      },
    ],
    practice:
      'Trên myDeutschFlow, Niklas là người phỏng vấn cho nhóm nghề phục vụ nhà hàng. Bạn luyện trả lời bằng giọng nói tiếng Đức, làm quen với câu hỏi nối tiếp và nhận nhận xét chi tiết ngay sau buổi.',
    faqs: [
      {
        q: 'Mẫu STAR trong phỏng vấn phục vụ bàn gồm những ý nào?',
        a: 'STAR là viết tắt của Situation (tình huống), Task (nhiệm vụ), Action (hành động cụ thể của bạn) và Result (kết quả sau đó). Cách kể này giúp bạn tránh trả lời chung chung.',
      },
      {
        q: 'Có thể luyện phỏng vấn Kellner/in trên điện thoại không?',
        a: 'Có. Bạn dùng được trên ứng dụng iPhone hoặc trên trình duyệt web ở máy tính và điện thoại Android.',
      },
      {
        q: 'Người mới đăng ký có được luyện thử miễn phí không?',
        a: 'Có. Tài khoản mới có 7 ngày dùng thử miễn phí, không cần thanh toán trước và không tự động trừ tiền.',
      },
    ],
  },
  {
    slug: 'mau-cau-phong-van-le-tan-khach-san',
    title: 'Mẫu câu phỏng vấn lễ tân khách sạn ở Đức',
    description:
      'Mẫu câu trả lời phỏng vấn tiếng Đức vị trí lễ tân khách sạn (Rezeptionist/in): xử lý phàn nàn, sửa lỗi đặt phòng và thu ngân, từ vựng khách sạn và lỗi ngữ pháp hay gặp.',
    h1: 'Mẫu câu phỏng vấn tiếng Đức vị trí lễ tân khách sạn (Rezeptionist/in)',
    lead:
      'Dành cho ứng viên chuẩn bị phỏng vấn vị trí Rezeptionist/in (Hotel) hoặc nhóm ngành khách sạn tại Đức. Ba câu hỏi dưới đây chép nguyên văn từ bộ câu hỏi của Nina trên myDeutschFlow.',
    published: '2026-12-15',
    occupationCode: 'rezeptionist_hotel',
    occupationNameDe: 'Rezeptionist/in (Hotel)',
    crumb: 'Lễ tân khách sạn',
    vocabTitle: 'Từ vựng quầy lễ tân khách sạn nên thuộc',
    interviewer: 'Nina',
    intro:
      'Quầy lễ tân là ấn tượng đầu tiên của khách sạn. Trong buổi phỏng vấn tiếng Đức, người tuyển dụng đặc biệt quan sát sự lịch sự trong cách xưng hô Sie, thái độ trung thực khi gặp sai sót về đặt phòng hoặc thanh toán, và khả năng xử lý tình huống bình tĩnh.',
    questions: [
      {
        de: 'Bitte stellen Sie sich kurz vor: Werdegang, relevante Erfahrung für Rezeptionist/in (Hotel), und Ihr nächster Schritt.',
        vi: 'Mời bạn giới thiệu ngắn về bản thân: quá trình học tập và làm việc, kinh nghiệm liên quan đến vị trí Rezeptionist/in (Hotel), và bước tiếp theo bạn hướng tới.',
        tip: 'Nêu rõ kinh nghiệm tiếp đón khách, ngoại ngữ bạn sử dụng, phần mềm đặt phòng từng tiếp xúc (nếu có) và mục tiêu gắn bó trong ngành khách sạn tại Đức.',
        sample:
          'Ich heiße Trang und komme aus Hai Phong. Ich habe Tourismus studiert und ein Jahr an der Rezeption eines Stadthotels gearbeitet. Dort war ich für Check-in, Check-out und Gästebetreuung zuständig. Jetzt möchte ich in einem Hotel in Deutschland arbeiten.',
      },
      {
        de: 'Wie behandeln Sie einen unzufriedenen Gast? STAR-Beispiel für Rezeptionist/in (Hotel).',
        vi: 'Bạn xử lý thế nào khi gặp khách không hài lòng? Hãy nêu ví dụ STAR cho vị trí Rezeptionist/in (Hotel).',
        tip: 'Chọn một tình huống phổ biến như phòng chưa dọn xong đúng giờ hoặc phòng gần khu vực ồn. Nêu rõ bạn xin lỗi, kiểm tra phòng trống thay thế và cập nhật cho khách ra sao.',
        sample:
          'Ein Gast war unzufrieden, weil sein Zimmer zur Straße hin zu laut war. Ich habe ihm ruhig zugehört, mich entschuldigt und sofort ein ruhiges Zimmer zum Innenhof organisiert. Der Gast hat sich bedankt und seinen Aufenthalt verlängert.',
      },
      {
        de: 'Nennen Sie einen Fehler an Kasse/Reservierung und wie Sie ihn korrigiert haben.',
        vi: 'Hãy kể một sai sót tại quầy thu ngân hoặc đặt phòng và cách bạn khắc phục.',
        tip: 'Thể hiện sự trung thực và trách nhiệm: phát hiện sớm, không giấu lỗi, báo trưởng ca, lập hóa đơn điều chỉnh (Stornorechnung) và đặt bước kiểm tra chéo để không lặp lại.',
        sample:
          'Einmal habe ich das Frühstück doppelt auf einer Rechnung gebucht. Ich habe den Fehler beim Kassenabschluss bemerkt, eine Korrekturrechnung erstellt, den Gast informiert und den Schichtleiter verständigt. Seitdem prüfe ich jede Buchung vor dem Druck doppelt.',
      },
    ],
    vocab: [
      { de: 'die Rezeption / der Empfang', vi: 'quầy lễ tân' },
      { de: 'die Buchung', vi: 'lượt đặt phòng' },
      { de: 'der Check-in / der Check-out', vi: 'nhận phòng / trả phòng' },
      { de: 'das Einzelzimmer / das Doppelzimmer', vi: 'phòng đơn / phòng đôi' },
      { de: 'die Zimmerkarte', vi: 'thẻ phòng' },
      { de: 'die Stornierung', vi: 'hủy đặt phòng' },
      { de: 'die Rechnung', vi: 'hóa đơn' },
      { de: 'der Kassenabschluss', vi: 'chốt sổ thu ngân cuối ca' },
      { de: 'der Aufenthalt', vi: 'thời gian lưu trú' },
      { de: 'das Frühstücksbuffet', vi: 'tiệc sáng tự chọn' },
      { de: 'der Zimmerservice', vi: 'dịch vụ phòng' },
      { de: 'die Kurtaxe', vi: 'thuế lưu trú địa phương' },
    ],
    mistakes: [
      {
        wrong: 'Ich möchte arbeiten an der Rezeption.',
        right: 'Ich möchte an der Rezeption arbeiten.',
        why: 'Với động từ khuyết thiếu möchte, động từ nguyên mẫu arbeiten phải đứng cuối câu.',
      },
      {
        wrong: 'Wir haben einen freien Zimmer für Sie.',
        right: 'Wir haben ein freies Zimmer für Sie.',
        why: 'Zimmer là giống trung (das Zimmer), nên Akkusativ không xác định dùng ein freies Zimmer.',
      },
      {
        wrong: 'Können Sie mir Ihren Pass geben, bitte? Ich mache Kopie.',
        right: 'Dürfte ich bitte kurz Ihren Ausweis sehen?',
        why: 'Ở quầy lễ tân Đức, câu đề nghị lịch sự bằng Konjunktiv II (Dürfte ich / Könnten Sie) tạo thiện cảm tốt hơn nhiều.',
      },
    ],
    practice:
      'Trên myDeutschFlow, Nina đóng vai người phỏng vấn cho nhóm lễ tân khách sạn và concierge. Bạn luyện đối đáp trực tiếp bằng giọng nói tiếng Đức để quen cách dùng ngôn ngữ lịch sự khi xử lý tình huống với khách.',
    faqs: [
      {
        q: 'Phỏng vấn lễ tân khách sạn nên xưng hô du hay Sie?',
        a: 'Luôn dùng ngôi lịch sự Sie trong buổi phỏng vấn và khi mô phỏng giao tiếp với khách, trừ khi người phỏng vấn chủ động đề nghị đổi sang du.',
      },
      {
        q: 'Nếu chưa từng gặp lỗi lớn ở thu ngân thì trả lời câu 3 thế nào?',
        a: 'Bạn có thể kể một lỗi nhỏ có thật trong quá trình học, thực tập hoặc làm việc (nhập nhầm giờ, nhầm ngày hoặc sai mục phụ thu) và tập trung vào cách bạn phát hiện, sửa lỗi và phòng ngừa.',
      },
      {
        q: 'Tôi có thể luyện cả phỏng vấn lẫn viết email tiếng Đức trên myDeutschFlow không?',
        a: 'Có. Bạn có thể chấm thử bài viết miễn phí ở trang Chấm thử bài viết hoặc tạo tài khoản dùng thử 7 ngày để luyện nói AI và học lộ trình A1–B1.',
      },
    ],
  },
  {
    slug: 'mau-cau-phong-van-van-hanh-may',
    title: 'Mẫu câu phỏng vấn vận hành máy ở Đức',
    description:
      'Mẫu câu trả lời phỏng vấn tiếng Đức nghề vận hành máy (Maschinenbediener/in): an toàn lao động, bảo trì và xử lý sự cố máy, từ vựng nhà xưởng và lỗi hay gặp.',
    h1: 'Mẫu câu phỏng vấn tiếng Đức nghề vận hành máy (Maschinenbediener/in)',
    lead:
      'Dành cho ứng viên chuẩn bị phỏng vấn vị trí Maschinenbediener/in (thợ vận hành máy) hoặc nhóm kỹ thuật sản xuất tại Đức. Ba câu hỏi dưới đây chép nguyên văn từ bộ câu hỏi của Max trên myDeutschFlow.',
    published: '2026-12-15',
    occupationCode: 'maschinenbediener',
    occupationNameDe: 'Maschinenbediener/in',
    crumb: 'Vận hành máy',
    vocabTitle: 'Từ vựng nhà xưởng & vận hành máy nên thuộc',
    interviewer: 'Max',
    intro:
      'Trong ngành sản xuất công nghiệp tại Đức, hai yếu tố được nhà tuyển dụng kiểm tra kỹ nhất là ý thức an toàn lao động (Arbeitssicherheit) và quy trình kiểm tra – xử lý khi máy gặp lỗi. Câu trả lời rõ ràng theo từng bước tuần tự sẽ ghi điểm cao hơn câu văn hoa mỹ.',
    questions: [
      {
        de: 'Bitte stellen Sie sich kurz vor: Werdegang, relevante Erfahrung für Maschinenbediener/in, und Ihr nächster Schritt.',
        vi: 'Mời bạn giới thiệu ngắn về bản thân: quá trình học tập và làm việc, kinh nghiệm liên quan đến vị trí Maschinenbediener/in, và bước tiếp theo bạn hướng tới.',
        tip: 'Nêu rõ loại máy móc hoặc dây chuyền bạn từng vận hành, thời gian làm việc, khả năng làm theo ca (Schichtarbeit) và mục tiêu của bạn ở Đức.',
        sample:
          'Ich heiße Hung und komme aus Bac Ninh. Ich habe drei Jahre in einer Produktionshalle als Maschinenbediener gearbeitet und Anlagen eingestellt sowie die Qualität kontrolliert. Jetzt möchte ich in einem Industrieunternehmen in Deutschland arbeiten.',
      },
      {
        de: 'Nennen Sie einen Sicherheitsvorfall oder Beinahe-Unfall und Ihre Maßnahmen für Maschinenbediener/in.',
        vi: 'Hãy kể một sự cố an toàn hoặc tình huống suýt xảy ra tai nạn và biện pháp bạn đã làm cho vị trí Maschinenbediener/in.',
        tip: 'Nêu rõ trình tự: bấm dừng khẩn cấp (Not-Aus) hoặc ngắt nguồn, đảm bảo an toàn khu vực, báo ngay cho tổ trưởng/bộ phận kỹ thuật và ghi nhận để ngăn tái diễn.',
        sample:
          'Einmal hat sich eine Schutzabdeckung während des Betriebs gelockert. Ich habe sofort den Not-Aus-Schalter gedrückt, den Bereich abgesichert und den Schichtleiter informiert. Erst nach der Prüfung durch die Instandhaltung wurde die Maschine wieder gestartet.',
      },
      {
        de: 'Wie führen Sie Wartung oder Störungssuche an einer Maschine durch — konkreter Ablauf.',
        vi: 'Bạn thực hiện bảo trì hoặc tìm nguyên nhân sự cố trên máy theo quy trình cụ thể nào?',
        tip: 'Mô tả theo chuỗi rõ ràng: đọc mã lỗi trên bảng điều khiển, tắt nguồn khóa an toàn, kiểm tra theo checklist bảo trì, xử lý trong phạm vi cho phép hoặc báo bộ phận bảo trì (Instandhaltung) và ghi sổ bàn giao ca.',
        sample:
          'Zuerst lese ich die Fehlermeldung auf dem Display und schalte die Maschine sicher aus. Danach prüfe ich Sensoren, Materialzufuhr und Verschleißteile nach Checkliste. Wenn es ein größerer Defekt ist, rufe ich die Instandhaltung und dokumentiere alles im Schichtbuch.',
      },
    ],
    vocab: [
      { de: 'die Maschine / die Anlage', vi: 'máy móc / dây chuyền thiết bị' },
      { de: 'die Arbeitssicherheit', vi: 'an toàn lao động' },
      { de: 'die Schutzausrüstung', vi: 'đồ bảo hộ lao động' },
      { de: 'der Not-Aus-Schalter', vi: 'nút dừng khẩn cấp' },
      { de: 'die Störung', vi: 'sự cố / trục trặc máy' },
      { de: 'die Fehlermeldung', vi: 'thông báo lỗi trên màn hình' },
      { de: 'die Wartung', vi: 'bảo trì định kỳ' },
      { de: 'die Instandhaltung', vi: 'bộ phận bảo trì – sửa chữa' },
      { de: 'die Qualitätskontrolle', vi: 'kiểm tra chất lượng sản phẩm' },
      { de: 'das Werkstück', vi: 'phôi / chi tiết gia công' },
      { de: 'die Schichtübergabe', vi: 'bàn giao ca làm việc' },
      { de: 'der Schichtleiter', vi: 'tổ trưởng / quản đốc ca' },
    ],
    mistakes: [
      {
        wrong: 'Ich habe die Maschine ausgeschalten.',
        right: 'Ich habe die Maschine ausgeschaltet.',
        why: 'Quá khứ phân từ (Partizip II) của ausschalten là ausgeschaltet (động từ quy tắc).',
      },
      {
        wrong: 'Wenn die Maschine stoppt, ich rufe den Techniker.',
        right: 'Wenn die Maschine stoppt, rufe ich den Techniker.',
        why: 'Khi mệnh đề phụ với wenn đứng trước, mệnh đề chính bắt đầu ngay bằng động từ chia (rufe ich).',
      },
      {
        wrong: 'Ich trage immer der Schutzhelm.',
        right: 'Ich trage immer den Schutzhelm.',
        why: 'Động từ tragen đi với Akkusativ nên der Schutzhelm đổi thành den Schutzhelm.',
      },
    ],
    practice:
      'Trên myDeutschFlow, Max đóng vai người phỏng vấn cho nhóm vận hành máy và cơ khí công nghiệp. Bạn có thể luyện nói lặp lại các quy trình an toàn – bảo trì bằng tiếng Đức cho tới khi diễn đạt trôi chảy.',
    faqs: [
      {
        q: 'Nếu vốn từ kỹ thuật tiếng Đức còn ít thì luyện phỏng vấn thế nào?',
        a: 'Hãy thuộc trước khoảng 10–12 từ khóa cốt lõi ở bảng trên (Not-Aus, Wartung, Störung, Schichtübergabe) rồi trả lời câu ngắn, rõ chủ ngữ – động từ thay vì cố ghép câu quá dài.',
      },
      {
        q: 'Buổi luyện phỏng vấn với Max có chấm phát âm và ngữ pháp không?',
        a: 'Có. Cuối buổi bạn nhận báo cáo chỉ ra câu bạn đã nói, lỗi ngữ pháp hoặc từ dùng chưa sát và câu gợi ý để luyện lại.',
      },
      {
        q: 'Tôi có thể dùng tài khoản miễn phí để luyện thử không?',
        a: 'Tài khoản mới được dùng thử 7 ngày miễn phí, không cần thanh toán trước và không tự động trừ tiền.',
      },
    ],
  },
  {
    slug: 'phong-van-tho-lam-banh-baecker',
    title: 'Cách trả lời phỏng vấn thợ làm bánh ở Đức',
    description:
      'Cách trả lời phỏng vấn tiếng Đức nghề thợ làm bánh mì (Bäcker/in): xử lý phản hồi khách hàng, tiêu chuẩn vệ sinh tiệm bánh, từ vựng lò bánh và lỗi hay gặp.',
    h1: 'Trả lời phỏng vấn tiếng Đức nghề thợ làm bánh (Bäcker/in): mẫu câu và từ vựng',
    lead:
      'Dành cho người chuẩn bị phỏng vấn vị trí Bäcker/in (thợ làm bánh mì) tại các tiệm bánh hoặc xưởng bánh ở Đức. Ba câu hỏi dưới đây chép nguyên văn từ bộ câu hỏi của Thomas trên myDeutschFlow.',
    published: '2026-12-15',
    occupationCode: 'baecker',
    occupationNameDe: 'Bäcker/in',
    crumb: 'Thợ làm bánh (Bäcker)',
    vocabTitle: 'Từ vựng tiệm bánh & xưởng bánh nên thuộc',
    interviewer: 'Thomas',
    intro:
      'Nghề làm bánh tại Đức đòi hỏi tính kỷ luật với giờ giấc làm ca sớm, độ chính xác khi cân nguyên liệu – kiểm soát nhiệt độ và tuân thủ vệ sinh thực phẩm rất nghiêm ngặt. Trả lời rõ quy trình hằng ngày của bạn sẽ giúp người phỏng vấn thấy ngay tác phong nghề nghiệp.',
    questions: [
      {
        de: 'Bitte stellen Sie sich kurz vor: Werdegang, relevante Erfahrung für Bäcker/in, und Ihr nächster Schritt.',
        vi: 'Mời bạn giới thiệu ngắn về bản thân: quá trình học tập và làm việc, kinh nghiệm liên quan đến vị trí Bäcker/in, và bước tiếp theo bạn hướng tới.',
        tip: 'Nói ngắn về kinh nghiệm làm bánh hoặc bếp của bạn, khả năng dậy sớm làm ca sáng, và lý do bạn chọn học nghề hoặc làm Bäcker/in ở Đức.',
        sample:
          'Ich heiße Tuan und komme aus Hue. Ich arbeite seit zwei Jahren in einer Bäckerei und bereite täglich Brotteig und Kleingebäck zu. Frühschicht ist für mich kein Problem, und mein nächster Schritt ist eine Ausbildung als Bäcker in Deutschland.',
      },
      {
        de: 'Wie gehen Sie mit einer schwierigen Kundenreklamation um? Konkretes Beispiel für Bäcker/in.',
        vi: 'Bạn xử lý thế nào khi khách hàng khiếu nại khó tính? Hãy nêu một ví dụ cụ thể cho vị trí Bäcker/in.',
        tip: 'Nêu một ví dụ sát thực tế (bánh bị nướng hơi sẫm hoặc giao nhầm loại bánh đặt trước): lắng nghe bình tĩnh, đổi bánh mới ngay và kiểm tra lại khâu kiểm soát chất lượng.',
        sample:
          'Ein Kunde hat einmal reklamiert, dass sein vorbestelltes Brot zu dunkel gebacken war. Ich habe mich höflich entschuldigt, ihm sofort ein frisches Brot gegeben und danach die Backzeit im Ofen überprüft, damit der Fehler nicht wieder passiert.',
      },
      {
        de: 'Welche Hygiene- und Qualitätsstandards sind in Ihrem Bereich kritisch — Praxisbeispiel.',
        vi: 'Những tiêu chuẩn vệ sinh và chất lượng nào là quan trọng nhất trong công việc của bạn? Hãy nêu ví dụ thực tế.',
        tip: 'Nhắc tới kiểm soát nhiệt độ tủ ủ/kho lạnh, vệ sinh bề mặt làm bột, phân tách chất gây dị ứng (Allergene như hạt, sữa, gluten) và kiểm tra hạn dùng nguyên liệu.',
        sample:
          'Besonders wichtig sind saubere Arbeitsflächen, korrekte Lagertemperaturen und die klare Trennung von Allergenen wie Nüssen oder Milch. Vor jeder Schicht prüfe ich das Mindesthaltbarkeitsdatum der Zutaten und reinige die Maschinen nach Plan.',
      },
    ],
    vocab: [
      { de: 'die Bäckerei / die Backstube', vi: 'tiệm bánh / xưởng làm bánh' },
      { de: 'der Teig', vi: 'bột nhào' },
      { de: 'der Sauerteig', vi: 'men chua tự nhiên' },
      { de: 'der Backofen', vi: 'lò nướng bánh' },
      { de: 'die Backzeit', vi: 'thời gian nướng' },
      { de: 'die Frühschicht', vi: 'ca làm sáng sớm' },
      { de: 'die Zutat / die Zutaten', vi: 'nguyên liệu' },
      { de: 'das Mehl', vi: 'bột mì' },
      { de: 'die Hefe', vi: 'men nở' },
      { de: 'das Kleingebäck', vi: 'các loại bánh nhỏ (Brötchen)' },
      { de: 'die Qualitätskontrolle', vi: 'kiểm soát chất lượng' },
      { de: 'das Mindesthaltbarkeitsdatum', vi: 'hạn sử dụng tốt nhất' },
    ],
    mistakes: [
      {
        wrong: 'Ich stehe jeden Tag um 3 Uhr auf, weil die Bäckerei früh öffnet sich.',
        right: 'Ich stehe jeden Tag um 3 Uhr auf, weil die Bäckerei früh öffnet.',
        why: 'Động từ öffnen với nghĩa tiệm mở cửa không dùng đại từ phản thân sich.',
      },
      {
        wrong: 'Ich habe viel Erfahrung in Backen.',
        right: 'Ich habe viel Erfahrung im Backen.',
        why: 'Cụm cố định dùng giới từ in + dem → im Backen (hoặc beim Backen).',
      },
      {
        wrong: 'Die Kunden war sehr freundlich.',
        right: 'Die Kunden waren sehr freundlich.',
        why: 'Die Kunden là số nhiều nên động từ sein chia ở quá khứ đơn là waren.',
      },
    ],
    practice:
      'Trên myDeutschFlow, Thomas đóng vai người phỏng vấn cho nhóm nghề làm bánh mì và bánh ngọt. Bạn luyện nói từng câu bằng tiếng Đức và nhận nhận xét ngữ pháp, từ vựng ngay sau khi kết thúc buổi.',
    faqs: [
      {
        q: 'Người phỏng vấn nghề làm bánh ở Đức có hay hỏi về ca làm sáng sớm không?',
        a: 'Rất thường xuyên. Bạn nên nói rõ sự sẵn sàng làm ca sáng sớm (Frühschicht) và cách bạn giữ sức khỏe, giờ giấc đều đặn.',
      },
      {
        q: 'Từ vựng nghề làm bánh trong bài có dùng để luyện nói luôn được không?',
        a: 'Được. Bạn có thể tự nhẩm bảng từ vựng ngay trên trang này hoặc sang trang Tra cứu từ vựng nghề để ôn theo mạo từ der/die/das.',
      },
      {
        q: 'Luyện thử với Thomas có cần thanh toán trước không?',
        a: 'Không. Tài khoản mới có 7 ngày dùng thử miễn phí, không cần thanh toán trước và không tự trừ tiền.',
      },
    ],
  },
]

/** Ngày sửa nội dung thật của bài — dùng cho `dateModified`, dòng "Cập nhật" và `lastmod` sitemap. */
export function guideUpdated(a: Pick<GuideArticle, 'published' | 'updated'>): string {
  return a.updated ?? a.published
}

export function guideArticle(slug: string): GuideArticle | undefined {
  return GUIDE_ARTICLES.find((a) => a.slug === slug)
}

/**
 * Tiêu đề thẻ `<title>` của một bài: tên bài + thương hiệu, cùng kiểu với trang mục lục `/cam-nang/`. Quá 60
 * ký tự thì bỏ đuôi thương hiệu (giống trang nghề) — chỉ là lưới an toàn: luật bài viết (đặc tả SEO 18/11)
 * bắt tên bài ≤ 44 ký tự để không bao giờ rơi vào nhánh này (test `camNang.test.ts`).
 */
export function guideDocumentTitle(title: string): string {
  const full = `${title} · myDeutschFlow`
  return full.length <= 60 ? full : title
}
