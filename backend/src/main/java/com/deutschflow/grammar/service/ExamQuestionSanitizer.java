package com.deutschflow.grammar.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;

/**
 * Strips answer-key fields from an exam's {@code sections_json} before it is sent to
 * the browser while an attempt is in progress, and annotates each question with a
 * non-revealing {@code type} so the UI can still pick the right answer widget.
 *
 * <p>The stored {@code mock_exams.sections_json} contains the correct answers
 * ({@code correct}/{@code correct_answer}) and explanations ({@code explanation_vi})
 * needed for server-side scoring and post-submission review. Those MUST NOT reach the
 * client during the exam — otherwise a student can read every answer straight from the
 * network response (or React state) before submitting.
 *
 * <p>Safe by construction: scoring ({@link ExamScoringService}) and the review endpoint
 * both re-read {@code sections_json} directly from the DB, so removing the client copy
 * does not affect grading or review.
 */
@Component
public class ExamQuestionSanitizer {
    private static final ObjectMapper om = new ObjectMapper();

    /**
     * Answer-revealing fields removed from every question item before serving. Từ Xưởng đề (V376): câu bằng
     * chứng, bẫy theo phương án và nhãn độ khó cũng lộ đáp án nên bỏ cùng.
     */
    private static final List<String> ANSWER_FIELDS =
            List.of("correct", "correct_answer", "explanation_vi", "explanation",
                    "evidence", "traps", "difficulty_target", "difficulty_measured", "difficulty_empirical");

    /**
     * Parse the stored {@code sections_json}, annotate each item with a {@code type},
     * strip answer-key fields, and return the sanitized JSON string.
     *
     * @return sanitized JSON, the original value if it is null/blank, or {@code null}
     *         if parsing fails — callers must NEVER fall back to the raw answer-bearing
     *         JSON on failure.
     */
    public String stripAnswerKey(String sectionsJson) {
        return stripAnswerKey(sectionsJson, null);
    }

    /**
     * Lọc đáp án VÀ nhúng dấu vân tay vô hình (Zero-Width Canary 32-bit của {@code watermarkUserId})
     * vào các trường văn bản câu hỏi / đề viết ({@code vorspann_de}, {@code question}, {@code prompt}).
     *
     * <p><b>Quan trọng:</b> TUYỆT ĐỐI không chèn ký tự vào {@code teil.context} để bảo toàn tuyệt đối
     * chỉ số ký tự {@code [s, e]} của công cụ bút tô màu {@code PassageMarker} và {@code evidenceRanges}.
     */
    public String stripAnswerKey(String sectionsJson, Long watermarkUserId) {
        if (sectionsJson == null || sectionsJson.isBlank()) {
            return sectionsJson;
        }
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> root = om.readValue(sectionsJson, Map.class);
            String canary = watermarkUserId != null && watermarkUserId > 0 ? encodeCanary(watermarkUserId) : null;
            if (root.get("sections") instanceof List<?> sections) {
                for (Object section : sections) {
                    if (section instanceof Map<?, ?> s) {
                        sanitizeSection(castMap(s), canary);
                    }
                }
            }
            return om.writeValueAsString(root);
        } catch (Exception e) {
            // Fail safe: never serve the raw JSON (which still holds the answers).
            return null;
        }
    }

    private void sanitizeSection(Map<String, Object> section, String canary) {
        Object teileRaw = section.get("teile");
        Collection<Object> teile;
        if (teileRaw instanceof List<?> list) {
            teile = new ArrayList<>(list);
        } else if (teileRaw instanceof Map<?, ?> map) {
            teile = new ArrayList<>(castMap(map).values());
        } else {
            return;
        }
        for (Object teilObj : teile) {
            if (!(teilObj instanceof Map<?, ?> teil)) {
                continue;
            }
            Map<String, Object> teilMap = castMap(teil);
            if (canary != null) {
                stampFieldIfPresent(teilMap, "vorspann_de", canary);
                stampFieldIfPresent(teilMap, "prompt", canary);
            }
            if (teilMap.get("items") instanceof List<?> items) {
                for (Object itemObj : items) {
                    if (itemObj instanceof Map<?, ?> item) {
                        Map<String, Object> itemMap = castMap(item);
                        sanitizeItem(itemMap);
                        if (canary != null) {
                            stampFieldIfPresent(itemMap, "question", canary);
                            stampFieldIfPresent(itemMap, "statement", canary);
                        }
                    }
                }
            }
            // telc A2 Schreiben Teil 1 (Xưởng đề, 10/11/2026): ô form mang đáp án — chỉ giữ tên ô cho học viên.
            if (teilMap.get("form_fields") instanceof List<?> fields) {
                for (Object f : fields) {
                    if (f instanceof Map<?, ?> field) {
                        Map<String, Object> m = castMap(field);
                        for (String k : FORM_ANSWER_FIELDS) m.remove(k);
                    }
                }
            }
        }
    }

    private static final char ZW_ZERO = '\u200B';
    private static final char ZW_ONE = '\u200C';
    private static final char ZW_GUARD = '\u2060';

    /** Mã hóa userId (32-bit không dấu) thành chuỗi Zero-Width kẹp giữa hai ký tự canh ZW_GUARD. */
    public static String encodeCanary(long userId) {
        long val = userId & 0xFFFFFFFFL;
        StringBuilder sb = new StringBuilder(34);
        sb.append(ZW_GUARD);
        for (int bit = 31; bit >= 0; bit--) {
            sb.append(((val >>> bit) & 1L) == 1L ? ZW_ONE : ZW_ZERO);
        }
        sb.append(ZW_GUARD);
        return sb.toString();
    }

    /** Giải mã ngược userId từ văn bản đề bị rò rỉ (trả null nếu không tìm thấy dấu vân tay hợp lệ). */
    public static Long extractWatermarkUserId(String leakedText) {
        if (leakedText == null) return null;
        int start = leakedText.indexOf(ZW_GUARD);
        while (start >= 0 && start + 33 < leakedText.length()) {
            if (leakedText.charAt(start + 33) == ZW_GUARD) {
                long acc = 0L;
                boolean valid = true;
                for (int i = 1; i <= 32; i++) {
                    char c = leakedText.charAt(start + i);
                    if (c == ZW_ONE) {
                        acc = (acc << 1) | 1L;
                    } else if (c == ZW_ZERO) {
                        acc = (acc << 1);
                    } else {
                        valid = false;
                        break;
                    }
                }
                if (valid && acc > 0) return acc;
            }
            start = leakedText.indexOf(ZW_GUARD, start + 1);
        }
        return null;
    }

    private static void stampFieldIfPresent(Map<String, Object> map, String key, String canary) {
        Object raw = map.get(key);
        if (!(raw instanceof String str) || str.length() < 8 || str.indexOf(ZW_GUARD) >= 0) return;
        int spaceIdx = str.indexOf(' ');
        if (spaceIdx > 0 && spaceIdx < str.length() - 1) {
            map.put(key, str.substring(0, spaceIdx) + canary + str.substring(spaceIdx));
        }
    }

    /** Khoá lộ đáp án trong một ô form có đáp án. */
    private static final List<String> FORM_ANSWER_FIELDS =
            List.of("answer", "accept", "explanation_vi", "evidence", "difficulty_target", "difficulty_measured");

    private void sanitizeItem(Map<String, Object> item) {
        // Derive type BEFORE stripping the answer key it is derived from.
        item.put("type", deriveType(item));
        for (String field : ANSWER_FIELDS) {
            item.remove(field);
        }
    }

    /**
     * Non-revealing question type, derived from the (still-present) answer key so the UI
     * can render the matching answer widget without ever seeing the answer itself. Mirrors
     * the legacy client-side detection: options ⇒ multiple choice, "richtig"/"falsch" ⇒
     * true/false, a single-letter answer ⇒ matching.
     */
    private String deriveType(Map<String, Object> item) {
        if (item.get("options") instanceof Map<?, ?> options && !options.isEmpty()) {
            return "MULTIPLE_CHOICE";
        }
        Object correct = item.get("correct");
        if (correct != null) {
            String c = correct.toString().trim();
            if (c.equalsIgnoreCase("richtig") || c.equalsIgnoreCase("falsch")) {
                return "RICHTIG_FALSCH";
            }
            if (c.length() == 1) {
                return "MATCHING";
            }
        }
        return "UNKNOWN";
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> castMap(Map<?, ?> map) {
        return (Map<String, Object>) map;
    }
}
