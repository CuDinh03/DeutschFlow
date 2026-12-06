package com.deutschflow.common.security;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import io.jsonwebtoken.Claims;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.TimeUnit;

/**
 * Thu hồi tức thời Access Token trước khi hết hạn 15 phút (khi người dùng {@code /api/auth/logout}
 * hoặc đặt lại mật khẩu {@code /api/auth/reset-password}).
 *
 * <p>Kết hợp bộ nhớ nội bộ Caffeine (0 ms, luôn sẵn sàng) và đồng bộ best-effort qua Redis (để cả hai
 * nhánh Blue-Green đều thấy lệnh thu hồi tức thì mà không làm chậm hay lỗi luồng đăng thực nếu Redis bận).
 */
@Slf4j
@Service
public class AccessTokenRevocationService {

    private static final Duration REVOCATION_TTL = Duration.ofMinutes(20);
    private static final String REDIS_JTI_PREFIX = "df:auth:revoked:jti:";
    private static final String REDIS_SUB_PREFIX = "df:auth:revoked:sub:";

    private final Cache<String, Boolean> revokedJtis = Caffeine.newBuilder()
            .expireAfterWrite(20, TimeUnit.MINUTES)
            .maximumSize(100_000)
            .build();

    private final Cache<String, Long> subjectInvalidBeforeEpochMs = Caffeine.newBuilder()
            .expireAfterWrite(20, TimeUnit.MINUTES)
            .maximumSize(50_000)
            .build();

    @Autowired(required = false)
    private StringRedisTemplate redisTemplate;

    /** Đưa mã định danh token ({@code jti}) vào danh sách thu hồi tức thời (khi đăng xuất). */
    public void revokeJti(String jti) {
        if (jti == null || jti.isBlank()) return;
        String normalized = jti.trim();
        revokedJtis.put(normalized, Boolean.TRUE);
        if (redisTemplate != null) {
            try {
                redisTemplate.opsForValue().set(REDIS_JTI_PREFIX + normalized, "1", REVOCATION_TTL);
            } catch (Exception e) {
                log.debug("[AccessTokenRevocation] Redis không sẵn sàng khi ghi jti (đã lưu Caffeine): {}", e.getMessage());
            }
        }
    }

    /** Thu hồi mọi access token của {@code email} được phát trước thời điểm đổi/đặt lại mật khẩu. */
    public void revokeAllIssuedBefore(String email, Instant cutoff) {
        if (email == null || email.isBlank() || cutoff == null) return;
        String key = email.trim().toLowerCase(Locale.ROOT);
        long cutoffMs = cutoff.toEpochMilli();
        subjectInvalidBeforeEpochMs.put(key, cutoffMs);
        if (redisTemplate != null) {
            try {
                redisTemplate.opsForValue().set(REDIS_SUB_PREFIX + key, String.valueOf(cutoffMs), REVOCATION_TTL);
            } catch (Exception e) {
                log.debug("[AccessTokenRevocation] Redis không sẵn sàng khi ghi mốc subject: {}", e.getMessage());
            }
        }
    }

    /** Kiểm tra {@code Claims} của access token đã bị thu hồi hay chưa. */
    public boolean isRevoked(Claims claims) {
        if (claims == null) return false;
        String jti = claims.getId();
        if (jti != null && !jti.isBlank()) {
            String trimmed = jti.trim();
            if (Boolean.TRUE.equals(revokedJtis.getIfPresent(trimmed))) {
                return true;
            }
            if (redisTemplate != null) {
                try {
                    if (Boolean.TRUE.equals(redisTemplate.hasKey(REDIS_JTI_PREFIX + trimmed))) {
                        revokedJtis.put(trimmed, Boolean.TRUE);
                        return true;
                    }
                } catch (Exception ignored) {
                    // Fail-open xuống lớp Caffeine nội bộ để không làm gián đoạn xác thực khi Redis chập chờn.
                }
            }
        }

        String subject = claims.getSubject();
        Date issuedAt = claims.getIssuedAt();
        if (subject != null && issuedAt != null) {
            String subKey = subject.trim().toLowerCase(Locale.ROOT);
            Long cutoffMs = subjectInvalidBeforeEpochMs.getIfPresent(subKey);
            if (cutoffMs == null && redisTemplate != null) {
                try {
                    String raw = redisTemplate.opsForValue().get(REDIS_SUB_PREFIX + subKey);
                    if (raw != null) {
                        cutoffMs = Long.parseLong(raw);
                        subjectInvalidBeforeEpochMs.put(subKey, cutoffMs);
                    }
                } catch (Exception ignored) {
                    // Bỏ qua lỗi mạng/parse Redis.
                }
            }
            // JWT `iat` có độ phân giải giây (làm tròn xuống giây), nên so sánh `< cutoffMs - 1000`
            // để không thu hồi nhầm token mới phát ngay trong cùng giây sau khi đổi mật khẩu.
            if (cutoffMs != null && issuedAt.getTime() + 1000L < cutoffMs) {
                return true;
            }
        }
        return false;
    }
}
