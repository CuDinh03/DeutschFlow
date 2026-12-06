package com.deutschflow.common.security;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Bộ lọc ẩn danh dữ liệu định danh cá nhân (PII Scrubber) trước khi đẩy dữ liệu người học ra các
 * nhà cung cấp LLM bên thứ ba (Groq, Fireworks, OpenAI, 9Router, Google Gemini).
 *
 * <p>Thiết kế chuyên biệt cho bài thi & hội thoại tiếng Đức (Goethe / telc):
 * <ul>
 *   <li>Thay thế email cá nhân thật, số điện thoại Việt Nam/Đức/Quốc tế, số tài khoản IBAN, thẻ thanh toán
 *       (kiểm tra thuật toán Luhn) và số CCCD 12 chữ số Việt Nam bằng các mẫu hợp lệ ngữ pháp tiếng Đức
 *       ({@code nutzer@beispiel.de}, {@code +49 30 0000000}, {@code DE00 0000 0000 0000 0000 00}…) để
 *       mô hình chấm điểm {@code Schreiben}/{@code Sprechen} không trừ điểm nhầm vì tưởng học viên bỏ trống.</li>
 *   <li>Giữ nguyên ngày tháng ({@code 15.08.2026}), giờ ({@code 14:30}), số tiền ({@code 350 Euro}),
 *       mã bưu điện Đức 5 chữ số ({@code 10115 Berlin}) và các miền mẫu trong đề bài ({@code @beispiel.de},
 *       {@code @muster.de}, {@code @example.com}).</li>
 * </ul>
 */
@Slf4j
@Component
public class AiPiiRedactor {

    public static final String SAFE_EMAIL = "nutzer@beispiel.de";
    public static final String SAFE_PHONE = "+49 30 0000000";
    public static final String SAFE_IBAN = "DE00 0000 0000 0000 0000 00";
    public static final String SAFE_CARD = "[REDACTED_CARD]";
    public static final String SAFE_ID = "[REDACTED_ID]";

    private static final Set<String> SAFE_EXAMPLE_DOMAINS = Set.of(
            "beispiel.de", "muster.de", "musterfirma.de", "example.com", "example.org", "example.net", "test.de"
    );

    private static final Pattern EMAIL_PATTERN = Pattern.compile(
            "\\b[A-Za-z0-9._%+\\-]+@([A-Za-z0-9.\\-]+\\.[A-Za-z]{2,24})\\b");

    // IBAN châu Âu phổ biến trong bài viết tiếng Đức (DE, AT, CH, NL, FR, BE, LU, IT, ES...)
    private static final Pattern IBAN_PATTERN = Pattern.compile(
            "\\b(?:DE|AT|CH|NL|FR|BE|LU|IT|ES)\\d{2}(?:[ \\-]?[A-Z0-9]{4}){3,6}(?:[ \\-]?[A-Z0-9]{1,4})?\\b");

    // Chuỗi 13-19 chữ số (cho phép cách hoặc gạch ngang đơn giữa các cụm 4 số) — chỉ che nếu qua kiểm tra Luhn.
    private static final Pattern CARD_CANDIDATE_PATTERN = Pattern.compile(
            "(?<!\\d|\\d\\.)(?:\\d[ \\-]?){12,18}\\d(?!\\d|\\.\\d)");

    // CCCD gắn chip Việt Nam 12 chữ số: mã tỉnh 001..096 + mã giới tính/thế kỷ (0..9) + 2 số năm sinh + 6 số ngẫu nhiên.
    private static final Pattern VN_CCCD_PATTERN = Pattern.compile(
            "(?<!\\d|\\d\\.)0(?:0[1-9]|[1-8]\\d|9[0-6])[0-9]\\d{8}(?!\\d|\\.\\d)");

    // Số điện thoại di động/cố định Việt Nam (+84 / 84 / 03x, 05x, 07x, 08x, 09x, 02x) và Quốc tế (+49, +43, +41, 015x/016x/017x Đức).
    private static final Pattern PHONE_PATTERN = Pattern.compile(
            "(?<!\\d|\\d\\.)(?:"
                    + "(?:\\+84|0084)[ \\-.]?(?:\\d[ \\-.]?){7,9}\\d"
                    + "|0(?:3[2-9]|5[25689]|7[06-9]|8[1-9]|9[0-9]|2[0-9])(?:[ \\-.]?\\d){7,8}"
                    + "|(?:\\+49|\\+43|\\+41|0049)[ \\-.]?(?:\\(0\\)[ \\-.]?)?(?:\\d[ \\-.]?){7,12}\\d"
                    + "|01[567]\\d(?:[ \\-.]?\\d){6,8}"
                    + ")(?!\\d|\\.\\d)");

    private final boolean enabled;

    public AiPiiRedactor(@Value("${app.security.ai-pii-redaction.enabled:true}") boolean enabled) {
        this.enabled = enabled;
    }

    public boolean isEnabled() {
        return enabled;
    }

    /** Ẩn danh PII trong văn bản do người dùng cung cấp trước khi gửi tới LLM bên ngoài. */
    public String redact(String text) {
        if (!enabled || text == null || text.isEmpty()) {
            return text;
        }
        String out = redactEmails(text);
        out = IBAN_PATTERN.matcher(out).replaceAll(SAFE_IBAN);
        out = redactLuhnCards(out);
        out = VN_CCCD_PATTERN.matcher(out).replaceAll(SAFE_ID);
        out = PHONE_PATTERN.matcher(out).replaceAll(SAFE_PHONE);
        return out;
    }

    private static String redactEmails(String input) {
        Matcher m = EMAIL_PATTERN.matcher(input);
        StringBuilder sb = null;
        while (m.find()) {
            String domain = m.group(1).toLowerCase(Locale.ROOT);
            if (SAFE_EXAMPLE_DOMAINS.contains(domain) || domain.endsWith(".example")) {
                continue;
            }
            if (sb == null) sb = new StringBuilder(input.length());
            m.appendReplacement(sb, Matcher.quoteReplacement(SAFE_EMAIL));
        }
        if (sb == null) return input;
        m.appendTail(sb);
        return sb.toString();
    }

    private static String redactLuhnCards(String input) {
        Matcher m = CARD_CANDIDATE_PATTERN.matcher(input);
        StringBuilder sb = null;
        while (m.find()) {
            String candidate = m.group();
            String digits = candidate.replaceAll("\\D", "");
            if (digits.length() < 13 || digits.length() > 19 || !passesLuhn(digits)) {
                continue;
            }
            if (sb == null) sb = new StringBuilder(input.length());
            m.appendReplacement(sb, Matcher.quoteReplacement(SAFE_CARD));
        }
        if (sb == null) return input;
        m.appendTail(sb);
        return sb.toString();
    }

    static boolean passesLuhn(String digits) {
        int sum = 0;
        boolean alternate = false;
        boolean nonZero = false;
        for (int i = digits.length() - 1; i >= 0; i--) {
            int n = digits.charAt(i) - '0';
            if (n < 0 || n > 9) return false;
            if (n != 0) nonZero = true;
            if (alternate) {
                n *= 2;
                if (n > 9) n -= 9;
            }
            sum += n;
            alternate = !alternate;
        }
        return nonZero && (sum % 10 == 0);
    }
}
