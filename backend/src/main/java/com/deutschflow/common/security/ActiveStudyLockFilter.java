package com.deutschflow.common.security;

import com.deutschflow.common.security.support.SupportSessionContextHolder;
import com.deutschflow.user.entity.User;
import io.jsonwebtoken.Claims;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.util.AntPathMatcher;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;

/**
 * Cổng thực thi quy tắc "Chỉ 1 thiết bị được làm bài / gọi AI tại một thời điểm" cho học viên ({@code STUDENT}).
 *
 * <p>Chỉ kích hoạt trên các đường dẫn làm bài, phòng thi và AI thực sự — KHÔNG khoá khi tab nền chỉ đọc
 * thông báo, Dashboard tổng quan hay hồ sơ cá nhân.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ActiveStudyLockFilter extends OncePerRequestFilter {

    private static final AntPathMatcher MATCHER = new AntPathMatcher();

    /** Các đường dẫn thực thi bài học, phòng thi và gọi AI (chiếm khoá làm bài). */
    private static final List<String> STUDY_AND_AI_PATTERNS = List.of(
            "/api/mock-exams/*/questions",
            "/api/mock-exams/*/start",
            "/api/mock-exams/attempts/**",
            "/api/mock-exams/practice/**",
            "/api/mock-exams/diagnostic/**",
            "/api/ai-speaking/**",
            "/api/speaking/**",
            "/api/ai/**",
            "/api/sessions/**",
            "/api/learning-sessions/**",
            "/api/vocabulary/practice/**",
            "/api/srs/**"
    );

    /** Các đường dẫn đọc danh mục/lịch sử thụ động bên trong tiền tố trên — KHÔNG chiếm khoá làm bài. */
    private static final List<String> PASSIVE_EXEMPT_GET_PATTERNS = List.of(
            "/api/ai-speaking/tts/personas",
            "/api/ai-speaking/sessions",
            "/api/ai-speaking/sessions/*/messages",
            "/api/ai-speaking/sessions/*/report",
            "/api/speaking/exam/sessions"
    );

    /** Các đường kết thúc bài/phiên — tự nhả khoá ngay (0 giây) sau khi xử lý xong để học viên đổi máy mượt mà. */
    private static final List<String> RELEASE_AFTER_PATTERNS = List.of(
            "/api/auth/logout",
            "/api/mock-exams/attempts/*/finish",
            "/api/mock-exams/attempts/*/stop",
            "/api/ai-speaking/sessions/*/end",
            "/api/speaking/exam/sessions/*/finish"
    );

    private final ActiveStudyLockService lockService;

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof User user)) {
            filterChain.doFilter(request, response);
            return;
        }
        // Chỉ áp dụng trên học viên thật; miễn trừ ADMIN/TEACHER/OWNER/MANAGER và phiên hỗ trợ chỉ-đọc.
        if (user.getRole() != User.Role.STUDENT || SupportSessionContextHolder.isActive()) {
            filterChain.doFilter(request, response);
            return;
        }

        String uri = request.getRequestURI();
        String method = request.getMethod() == null ? "GET" : request.getMethod().toUpperCase(Locale.ROOT);
        String deviceKey = resolveDeviceKey(request);

        if ("POST".equals(method) && "/api/auth/logout".equals(uri)) {
            try {
                filterChain.doFilter(request, response);
            } finally {
                lockService.release(user.getId(), deviceKey);
            }
            return;
        }

        if (!isActiveStudyEndpoint(method, uri)) {
            filterChain.doFilter(request, response);
            return;
        }

        if (!lockService.tryAcquireOrRenew(user.getId(), deviceKey)) {
            log.info("[ActiveStudyLock] Chặn đồng thời làm bài/gọi AI userId={} device={} uri={}",
                    user.getId(), deviceKey, uri);
            response.setStatus(HttpServletResponse.SC_CONFLICT);
            response.setCharacterEncoding("UTF-8");
            response.setContentType("application/problem+json");
            response.getWriter().write("{\"type\":\"https://deutschflow.com/errors/concurrent-study\","
                    + "\"title\":\"Conflict\",\"status\":409,"
                    + "\"detail\":\"Tài khoản đang trong phiên làm bài hoặc sử dụng AI trên một thiết bị khác. "
                    + "Mỗi thời điểm chỉ được học trên 1 thiết bị — vui lòng đóng bài đang mở trên thiết bị kia (hoặc chờ "
                    + lockService.getLeaseSeconds() + " giây) rồi thử lại.\","
                    + "\"extensions\":{\"code\":\"" + ActiveStudyLockService.ERROR_CODE + "\"}}");
            return;
        }

        boolean releaseOnComplete = !"GET".equals(method) && matchesAny(uri, RELEASE_AFTER_PATTERNS);
        try {
            filterChain.doFilter(request, response);
        } finally {
            if (releaseOnComplete && response.getStatus() < 400) {
                lockService.release(user.getId(), deviceKey);
            }
        }
    }

    private static boolean isActiveStudyEndpoint(String method, String uri) {
        if ("OPTIONS".equals(method) || "HEAD".equals(method)) return false;
        if ("GET".equals(method) && matchesAny(uri, PASSIVE_EXEMPT_GET_PATTERNS)) return false;
        return matchesAny(uri, STUDY_AND_AI_PATTERNS);
    }

    private static boolean matchesAny(String uri, List<String> patterns) {
        if (uri == null) return false;
        for (String p : patterns) {
            if (MATCHER.match(p, uri)) return true;
        }
        return false;
    }

    static String resolveDeviceKey(HttpServletRequest request) {
        Object claimsObj = request.getAttribute(AuthTokenAttributes.CLAIMS);
        if (claimsObj instanceof Claims claims) {
            String did = claims.get(JwtService.CLAIM_DEVICE_ID, String.class);
            String slot = claims.get(JwtService.CLAIM_SLOT, String.class);
            if (did != null && !did.isBlank()) {
                return (slot != null ? slot : "WEB") + ":" + did;
            }
        }
        String platform = request.getHeader("X-Platform");
        String slot = (platform != null && (platform.equalsIgnoreCase("ios") || platform.equalsIgnoreCase("android")))
                ? "MOBILE" : "WEB";
        String ua = request.getHeader("User-Agent");
        try {
            byte[] h = MessageDigest.getInstance("SHA-256")
                    .digest((slot + "|" + (ua == null ? "" : ua)).getBytes(StandardCharsets.UTF_8));
            return slot + ":legacy_" + HexFormat.of().formatHex(h).substring(0, 16);
        } catch (Exception e) {
            return slot + ":legacy";
        }
    }
}
