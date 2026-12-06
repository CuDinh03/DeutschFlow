package com.deutschflow.common.security;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.concurrent.TimeUnit;

/**
 * Khoá "Chỉ 1 thiết bị được làm bài / gọi AI tại một thời điểm" ({@code Active Study & AI Lease}).
 *
 * <p>Cho phép học viên giữ đăng nhập sẵn trên {@code 1 Web + 1 Mobile}, nhưng tại một thời điểm chỉ đúng 1 thiết bị
 * được phép vào phòng thi, làm bài lộ trình/từ vựng/SRS hoặc gọi đối tác AI (TTL trượt 45 giây; nhả ngay 0 giây khi
 * học viên nộp/dừng bài hoặc đăng xuất).
 */
@Slf4j
@Service
public class ActiveStudyLockService {

    public static final String ERROR_CODE = "CONCURRENT_STUDY_ACTIVE";
    private static final String REDIS_PREFIX = "df:studylock:u:";

    private final boolean enabled;
    private final long leaseSeconds;
    private final Cache<Long, Lease> localLeases;

    private record Lease(String deviceKey, long expiresAtMs) {}

    @Autowired(required = false)
    private StringRedisTemplate redisTemplate;

    public ActiveStudyLockService(
            @Value("${app.security.active-study-lock.enabled:true}") boolean enabled,
            @Value("${app.security.active-study-lock.lease-seconds:45}") long leaseSeconds) {
        this.enabled = enabled;
        this.leaseSeconds = Math.max(10L, leaseSeconds);
        this.localLeases = Caffeine.newBuilder()
                .expireAfterWrite(this.leaseSeconds + 15L, TimeUnit.SECONDS)
                .maximumSize(50_000)
                .build();
    }

    public long getLeaseSeconds() {
        return leaseSeconds;
    }

    /**
     * Cố gắng giữ/gia hạn quyền làm bài & gọi AI cho {@code deviceKey}.
     *
     * @return {@code true} nếu được phép (chưa có thiết bị nào giữ hoặc chính {@code deviceKey} đang giữ);
     *         {@code false} nếu một thiết bị khác đang hoạt động trong cửa sổ {@code leaseSeconds}.
     */
    public boolean tryAcquireOrRenew(long userId, String deviceKey) {
        if (!enabled || deviceKey == null || deviceKey.isBlank()) {
            return true;
        }
        String normalizedDevice = deviceKey.trim();
        long nowMs = System.currentTimeMillis();
        long ttlMs = leaseSeconds * 1000L;

        if (redisTemplate != null) {
            String rKey = REDIS_PREFIX + userId;
            try {
                Duration ttl = Duration.ofSeconds(leaseSeconds);
                Boolean acquired = redisTemplate.opsForValue().setIfAbsent(rKey, normalizedDevice, ttl);
                if (Boolean.TRUE.equals(acquired)) {
                    localLeases.put(userId, new Lease(normalizedDevice, nowMs + ttlMs));
                    return true;
                }
                String holder = redisTemplate.opsForValue().get(rKey);
                if (holder == null || holder.equals(normalizedDevice)) {
                    redisTemplate.opsForValue().set(rKey, normalizedDevice, ttl);
                    localLeases.put(userId, new Lease(normalizedDevice, nowMs + ttlMs));
                    return true;
                }
                return false;
            } catch (Exception e) {
                log.debug("[ActiveStudyLock] Redis bận, chuyển sang khoá nội bộ Caffeine: {}", e.getMessage());
            }
        }

        final boolean[] allowed = {false};
        localLeases.asMap().compute(userId, (uid, existing) -> {
            if (existing == null || existing.expiresAtMs() <= nowMs || existing.deviceKey().equals(normalizedDevice)) {
                allowed[0] = true;
                return new Lease(normalizedDevice, nowMs + ttlMs);
            }
            allowed[0] = false;
            return existing;
        });
        return allowed[0];
    }

    /** Nhả khoá ngay lập tức (0 giây) khi thiết bị đang giữ nộp bài, dừng phòng nói hoặc đăng xuất. */
    public void release(long userId, String deviceKey) {
        if (deviceKey == null || deviceKey.isBlank()) {
            localLeases.invalidate(userId);
        } else {
            localLeases.asMap().computeIfPresent(userId,
                    (uid, existing) -> existing.deviceKey().equals(deviceKey.trim()) ? null : existing);
        }
        if (redisTemplate != null) {
            String rKey = REDIS_PREFIX + userId;
            try {
                if (deviceKey == null || deviceKey.isBlank()) {
                    redisTemplate.delete(rKey);
                } else {
                    String holder = redisTemplate.opsForValue().get(rKey);
                    if (deviceKey.trim().equals(holder)) {
                        redisTemplate.delete(rKey);
                    }
                }
            } catch (Exception ignored) {
                // Best-effort cleanup
            }
        }
    }
}
