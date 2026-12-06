package com.deutschflow.user.service;

import com.deutschflow.user.entity.RefreshToken;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Ngữ cảnh thiết bị và khe phiên ({@code WEB} | {@code MOBILE}) của một lượt đăng nhập / làm mới phiên.
 */
public record SessionContext(
        String slot,
        String deviceId,
        String deviceLabel,
        String clientIp,
        boolean deviceOtpCapable,
        boolean newlyMintedWebCookie
) {
    public static final String DEVICE_ID_COOKIE = "df_did";
    public static final String DEVICE_ID_HEADER = "X-Device-Id";
    public static final String DEVICE_OTP_CAPABLE_HEADER = "X-Device-Otp-Capable";
    private static final Pattern VALID_DEVICE_ID = Pattern.compile("^[A-Za-z0-9._\\-]{8,64}$");

    public static SessionContext legacyDefault() {
        return new SessionContext(RefreshToken.SLOT_WEB, null, "Web Browser", null, true, false);
    }

    public static SessionContext fromRequest(HttpServletRequest request, String clientIp) {
        if (request == null) {
            return legacyDefault();
        }
        String platform = request.getHeader("X-Platform");
        boolean isMobile = platform != null
                && (platform.equalsIgnoreCase("ios") || platform.equalsIgnoreCase("android"));
        String slot = isMobile ? RefreshToken.SLOT_MOBILE : RefreshToken.SLOT_WEB;

        String ua = request.getHeader("User-Agent");
        String label = summarizeUserAgent(ua, platform);

        if (isMobile) {
            String headerDid = sanitizeDeviceId(request.getHeader(DEVICE_ID_HEADER));
            // Tương thích ngược cho bản iOS đã phát hành chưa gửi X-Device-Id: băm ổn định theo platform + User-Agent
            // để học viên đăng xuất rồi đăng nhập lại trên cùng chiếc iPhone vẫn được tính là 1 thiết bị.
            String did = headerDid != null
                    ? headerDid
                    : "mob_" + sha256Short(platform.toLowerCase(Locale.ROOT) + "|" + (ua == null ? "" : ua));
            boolean otpCapable = "1".equals(request.getHeader(DEVICE_OTP_CAPABLE_HEADER));
            return new SessionContext(slot, did, label, clientIp, otpCapable, false);
        }

        String cookieDid = readCookie(request, DEVICE_ID_COOKIE);
        String validCookieDid = sanitizeDeviceId(cookieDid);
        boolean newlyMinted = (validCookieDid == null);
        String did = validCookieDid != null ? validCookieDid : "web_" + UUID.randomUUID().toString().replace("-", "");
        // Web được deploy đồng bộ nên luôn hỗ trợ bước nhập mã OTP thiết bị mới.
        return new SessionContext(slot, did, label, clientIp, true, newlyMinted);
    }

    private static String sanitizeDeviceId(String raw) {
        if (raw == null) return null;
        String trimmed = raw.trim();
        return VALID_DEVICE_ID.matcher(trimmed).matches() ? trimmed : null;
    }

    private static String readCookie(HttpServletRequest req, String name) {
        Cookie[] cookies = req.getCookies();
        if (cookies == null) return null;
        for (Cookie c : cookies) {
            if (name.equals(c.getName())) {
                return c.getValue();
            }
        }
        return null;
    }

    static String summarizeUserAgent(String ua, String platform) {
        if (platform != null && platform.equalsIgnoreCase("ios")) return "iOS App";
        if (platform != null && platform.equalsIgnoreCase("android")) return "Android App";
        if (ua == null || ua.isBlank()) return "Web Browser";
        String browser = ua.contains("Edg/") ? "Edge"
                : ua.contains("Chrome/") ? "Chrome"
                : ua.contains("Firefox/") ? "Firefox"
                : ua.contains("Safari/") ? "Safari" : "Browser";
        String os = ua.contains("Mac OS X") ? "macOS"
                : ua.contains("Windows") ? "Windows"
                : ua.contains("iPhone") || ua.contains("iPad") ? "iOS"
                : ua.contains("Android") ? "Android"
                : ua.contains("Linux") ? "Linux" : "OS";
        return browser + " · " + os;
    }

    private static String sha256Short(String input) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest).substring(0, 28);
        } catch (Exception e) {
            return Integer.toHexString(input.hashCode());
        }
    }
}
