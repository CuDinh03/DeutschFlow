package com.deutschflow.common.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.URI;
import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Bảo vệ CSRF cho các request thay đổi dữ liệu sử dụng Cookie {@code HttpOnly} ({@code auth_access} / {@code refresh_token}).
 *
 * <p>Miễn trừ khi request mang {@code Authorization: Bearer} tường minh (ứng dụng Mobile Expo, tab SupportSession)
 * hoặc không mang cookie xác thực.
 */
@Slf4j
@Component
public class CookieCsrfOriginFilter extends OncePerRequestFilter {

    private static final Set<String> SAFE_METHODS = Set.of("GET", "HEAD", "OPTIONS", "TRACE");
    private static final Set<String> PROTECTED_COOKIES = Set.of("auth_access", "refresh_token");

    private final Set<String> allowedOrigins;

    public CookieCsrfOriginFilter(@Value("${app.cors.allowed-origins:http://localhost:3000}") String rawOrigins) {
        this.allowedOrigins = Arrays.stream(rawOrigins.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .map(s -> s.replaceAll("/+$", "").toLowerCase(Locale.ROOT))
                .collect(Collectors.toUnmodifiableSet());
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String method = request.getMethod();
        if (method == null || SAFE_METHODS.contains(method.toUpperCase(Locale.ROOT))) {
            filterChain.doFilter(request, response);
            return;
        }

        // Request mang Bearer header tường minh không phụ thuộc ambient cookie -> không dính CSRF trình duyệt.
        String authHeader = request.getHeader("Authorization");
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            filterChain.doFilter(request, response);
            return;
        }

        if (!hasProtectedAuthCookie(request.getCookies())) {
            filterChain.doFilter(request, response);
            return;
        }

        String secFetchSite = request.getHeader("Sec-Fetch-Site");
        if ("cross-site".equalsIgnoreCase(secFetchSite)) {
            reject(request, response, "Sec-Fetch-Site=cross-site");
            return;
        }

        String origin = request.getHeader("Origin");
        if (origin != null && !origin.isBlank()) {
            String normalized = origin.trim().replaceAll("/+$", "").toLowerCase(Locale.ROOT);
            if (!allowedOrigins.contains(normalized)) {
                reject(request, response, "Origin=" + origin);
                return;
            }
            filterChain.doFilter(request, response);
            return;
        }

        String referer = request.getHeader("Referer");
        if (referer != null && !referer.isBlank()) {
            String refOrigin = extractOrigin(referer);
            if (refOrigin == null || !allowedOrigins.contains(refOrigin)) {
                reject(request, response, "Referer=" + referer);
                return;
            }
        }

        filterChain.doFilter(request, response);
    }

    private static boolean hasProtectedAuthCookie(Cookie[] cookies) {
        if (cookies == null) return false;
        for (Cookie c : cookies) {
            if (PROTECTED_COOKIES.contains(c.getName()) && c.getValue() != null && !c.getValue().isBlank()) {
                return true;
            }
        }
        return false;
    }

    private static String extractOrigin(String url) {
        try {
            URI u = URI.create(url.trim());
            if (u.getScheme() == null || u.getHost() == null) return null;
            int port = u.getPort();
            String base = u.getScheme().toLowerCase(Locale.ROOT) + "://" + u.getHost().toLowerCase(Locale.ROOT);
            return (port > 0 && port != 80 && port != 443) ? base + ":" + port : base;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static void reject(HttpServletRequest request, HttpServletResponse response, String reason) throws IOException {
        log.warn("[CSRF] Chặn request {} {} có cookie xác thực từ nguồn không hợp lệ ({})",
                request.getMethod(), request.getRequestURI(), reason);
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setCharacterEncoding("UTF-8");
        response.setContentType("application/problem+json");
        response.getWriter().write("{\"type\":\"https://deutschflow.com/errors/csrf\",\"title\":\"Forbidden\","
                + "\"status\":403,\"detail\":\"Yêu cầu bị từ chối do nguồn gọi không hợp lệ.\","
                + "\"extensions\":{\"code\":\"CSRF_ORIGIN_MISMATCH\"}}");
    }
}
