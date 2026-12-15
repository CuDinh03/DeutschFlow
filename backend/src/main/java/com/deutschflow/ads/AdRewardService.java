package com.deutschflow.ads;

import com.deutschflow.common.quota.PlanBadge;
import com.deutschflow.common.quota.QuotaService;
import com.deutschflow.common.quota.QuotaVnCalendar;
import com.deutschflow.organization.service.OrgQuotaService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Nghiệp vụ cấp phiên Rewarded Ad, xác thực SSV chống gian lận và cộng ví năng lượng AI theo ngày VN.
 *
 * <p>Luật bảo vệ kinh doanh & pháp lý:
 * <ul>
 *   <li>TẮT 100% khi {@code app.ads.enabled=false}.</li>
 *   <li>TẮT 100% cho {@code PRO}/{@code ULTRA}, người đang dùng thử 7 ngày ({@code isTrial=true}),
 *       học viên trung tâm ({@code source=ORG}), và staff trung tâm ({@code membership.staff()}).</li>
 *   <li>Idempotent tuyệt đối theo {@code network_transaction_id} (UNIQUE) chống replay SSV.</li>
 * </ul>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AdRewardService {

    private static final Set<String> ALLOWED_PLACEMENTS = Set.of(
            "AI_QUOTA_WALL", "HOME_TOPUP", "SINGLE_PASS", "STREAK_FREEZE"
    );
    private static final Set<String> ALLOWED_PLATFORMS = Set.of("IOS", "ANDROID");

    public record AdConfigResponse(
            boolean enabled,
            boolean eligible,
            boolean interstitialEnabled,
            long rewardTokensPerView,
            int rewardDailyCap,
            int rewardUsedToday,
            long adBonusRemaining,
            int interstitialCooldownSec,
            int interstitialDailyCap,
            String iosRewardedUnitId,
            String androidRewardedUnitId,
            String iosInterstitialUnitId,
            String androidInterstitialUnitId
    ) {}

    public record AdSessionResponse(
            String sessionId,
            long rewardTokens,
            Instant expiresAtUtc
    ) {}

    public record AdSessionStatusResponse(
            String sessionId,
            String status,
            long rewardTokens,
            long adBonusRemaining,
            int rewardUsedToday,
            int rewardCapToday
    ) {}

    public enum SsvOutcome {
        GRANTED,
        DUPLICATE_IGNORED,
        INVALID_SIGNATURE,
        REJECTED
    }

    private final AdsProperties props;
    private final QuotaService quotaService;
    private final OrgQuotaService orgQuotaService;
    private final AdMobSsvVerifier ssvVerifier;
    private final JdbcTemplate jdbcTemplate;

    public AdConfigResponse getConfigForUser(long userId, Instant now) {
        boolean eligible = props.isEnabled() && isUserEligibleForAds(userId, now);
        DailyWalletRow wallet = loadDailyWallet(userId, QuotaVnCalendar.localDateOf(now));
        return new AdConfigResponse(
                props.isEnabled(),
                eligible,
                eligible && props.isInterstitialEnabled(),
                props.getRewardTokensPerView(),
                props.getRewardDailyCap(),
                wallet.rewardCount(),
                wallet.remaining(),
                props.getInterstitialCooldownSec(),
                props.getInterstitialDailyCap(),
                eligible ? props.getIosRewardedUnitId() : "",
                eligible ? props.getAndroidRewardedUnitId() : "",
                eligible && props.isInterstitialEnabled() ? props.getIosInterstitialUnitId() : "",
                eligible && props.isInterstitialEnabled() ? props.getAndroidInterstitialUnitId() : ""
        );
    }

    @Transactional
    public AdSessionResponse issueSession(long userId, String rawPlacement, String rawPlatform, Instant now) {
        if (!props.isEnabled()) {
            throw new IllegalStateException("Chức năng quảng cáo thưởng hiện đang tắt.");
        }
        if (!isUserEligibleForAds(userId, now)) {
            throw new IllegalStateException("Tài khoản của bạn không áp dụng lượt xem quảng cáo thưởng.");
        }
        String placement = normalize(rawPlacement, ALLOWED_PLACEMENTS, "AI_QUOTA_WALL");
        String platform = normalize(rawPlatform, ALLOWED_PLATFORMS, "IOS");

        DailyWalletRow wallet = loadDailyWallet(userId, QuotaVnCalendar.localDateOf(now));
        if (wallet.rewardCount() >= props.getRewardDailyCap()) {
            throw new IllegalStateException("Bạn đã đạt giới hạn lượt xem quảng cáo thưởng hôm nay.");
        }

        UUID sessionId = UUID.randomUUID();
        long rewardTokens = Math.max(1L, props.getRewardTokensPerView());
        Instant expiresAt = now.plus(Math.max(1, props.getSessionTtlMinutes()), ChronoUnit.MINUTES);

        jdbcTemplate.update("""
                        INSERT INTO ad_reward_sessions (id, user_id, placement, platform, reward_type, reward_tokens, status, created_at, expires_at)
                        VALUES (?, ?, ?, ?, 'AI_TOKENS', ?, 'ISSUED', ?, ?)
                        """,
                sessionId, userId, placement, platform, rewardTokens, Timestamp.from(now), Timestamp.from(expiresAt));

        return new AdSessionResponse(sessionId.toString(), rewardTokens, expiresAt);
    }

    @Transactional
    public SsvOutcome handleAdMobSsv(
            String rawQueryString,
            String userIdParam,
            String customDataSessionId,
            String transactionId,
            String keyId,
            String signature,
            String adUnit,
            Instant now
    ) {
        if (!props.isEnabled()) {
            return SsvOutcome.REJECTED;
        }
        if (!ssvVerifier.verifyCallback(rawQueryString, keyId, signature)) {
            log.warn("[AdMob SSV] Chữ ký không hợp lệ: tx={} keyId={}", transactionId, keyId);
            return SsvOutcome.INVALID_SIGNATURE;
        }
        if (transactionId == null || transactionId.isBlank() || customDataSessionId == null || customDataSessionId.isBlank()) {
            return SsvOutcome.REJECTED;
        }

        // Chốt idempotent theo network_transaction_id.
        Integer dup = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM ad_reward_ledger WHERE network_transaction_id = ?",
                Integer.class, transactionId);
        if (dup != null && dup > 0) {
            return SsvOutcome.DUPLICATE_IGNORED;
        }

        UUID sessionId;
        try {
            sessionId = UUID.fromString(customDataSessionId.trim());
        } catch (IllegalArgumentException e) {
            return SsvOutcome.REJECTED;
        }

        List<Map<String, Object>> rows = jdbcTemplate.queryForList("""
                        SELECT id, user_id, reward_tokens, status, expires_at
                        FROM ad_reward_sessions
                        WHERE id = ?
                        FOR UPDATE
                        """, sessionId);
        if (rows.isEmpty()) {
            return SsvOutcome.REJECTED;
        }

        Map<String, Object> session = rows.get(0);
        long sessionUserId = ((Number) session.get("user_id")).longValue();
        long rewardTokens = ((Number) session.get("reward_tokens")).longValue();
        String status = String.valueOf(session.get("status"));
        Timestamp expiresTs = (Timestamp) session.get("expires_at");

        if ("GRANTED".equals(status)) {
            return SsvOutcome.DUPLICATE_IGNORED;
        }
        if (!"ISSUED".equals(status) || (expiresTs != null && !now.isBefore(expiresTs.toInstant()))) {
            jdbcTemplate.update("UPDATE ad_reward_sessions SET status = 'EXPIRED' WHERE id = ? AND status = 'ISSUED'", sessionId);
            return SsvOutcome.REJECTED;
        }
        if (userIdParam != null && !userIdParam.isBlank() && !String.valueOf(sessionUserId).equals(userIdParam.trim())) {
            log.warn("[AdMob SSV] Lệch userId: session={} param={}", sessionUserId, userIdParam);
            return SsvOutcome.REJECTED;
        }

        LocalDate vnDay = QuotaVnCalendar.localDateOf(now);
        DailyWalletRow wallet = loadDailyWallet(sessionUserId, vnDay);
        if (wallet.rewardCount() >= props.getRewardDailyCap()) {
            jdbcTemplate.update("UPDATE ad_reward_sessions SET status = 'REJECTED' WHERE id = ?", sessionId);
            return SsvOutcome.REJECTED;
        }

        jdbcTemplate.update("""
                        INSERT INTO ad_reward_ledger
                            (ad_network, network_transaction_id, session_id, user_id, vn_day, reward_type, reward_tokens, ad_unit_id, ssv_key_id, verified_at)
                        VALUES ('ADMOB', ?, ?, ?, ?, 'AI_TOKENS', ?, ?, ?, ?)
                        """,
                transactionId.trim(), sessionId, sessionUserId, Date.valueOf(vnDay), rewardTokens, adUnit, keyId, Timestamp.from(now));

        jdbcTemplate.update("""
                        INSERT INTO user_ad_daily_wallets (user_id, vn_day, granted_tokens, spent_tokens, reward_count, updated_at)
                        VALUES (?, ?, ?, 0, 1, ?)
                        ON CONFLICT (user_id, vn_day)
                        DO UPDATE SET
                            granted_tokens = user_ad_daily_wallets.granted_tokens + EXCLUDED.granted_tokens,
                            reward_count = user_ad_daily_wallets.reward_count + 1,
                            updated_at = EXCLUDED.updated_at
                        """,
                sessionUserId, Date.valueOf(vnDay), rewardTokens, Timestamp.from(now));

        jdbcTemplate.update("""
                        UPDATE ad_reward_sessions
                        SET status = 'GRANTED', granted_at = ?
                        WHERE id = ?
                        """, Timestamp.from(now), sessionId);

        log.info("[AdMob SSV] Đã cộng +{} token cho userId={} (tx={})", rewardTokens, sessionUserId, transactionId);
        return SsvOutcome.GRANTED;
    }

    public AdSessionStatusResponse getSessionStatus(long userId, String rawSessionId, Instant now) {
        UUID sessionId = UUID.fromString(rawSessionId.trim());
        List<Map<String, Object>> rows = jdbcTemplate.queryForList("""
                        SELECT status, reward_tokens
                        FROM ad_reward_sessions
                        WHERE id = ? AND user_id = ?
                        """, sessionId, userId);
        if (rows.isEmpty()) {
            throw new IllegalArgumentException("Không tìm thấy phiên quảng cáo thưởng.");
        }
        Map<String, Object> r = rows.get(0);
        DailyWalletRow wallet = loadDailyWallet(userId, QuotaVnCalendar.localDateOf(now));
        return new AdSessionStatusResponse(
                sessionId.toString(),
                String.valueOf(r.get("status")),
                ((Number) r.get("reward_tokens")).longValue(),
                wallet.remaining(),
                wallet.rewardCount(),
                props.getRewardDailyCap()
        );
    }

    public boolean isUserEligibleForAds(long userId, Instant now) {
        OrgQuotaService.OrgMembership membership = orgQuotaService.resolveActiveMembership(userId);
        if (membership != null && membership.staff()) {
            return false;
        }
        PlanBadge badge = quotaService.resolvePlanBadge(userId, now);
        if (badge == null) return false;
        if ("ORG".equalsIgnoreCase(badge.source())) return false;
        if (badge.isTrial()) return false;
        return "DEFAULT".equalsIgnoreCase(badge.tier());
    }

    private DailyWalletRow loadDailyWallet(long userId, LocalDate vnDay) {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList("""
                        SELECT granted_tokens, spent_tokens, reward_count
                        FROM user_ad_daily_wallets
                        WHERE user_id = ? AND vn_day = ?
                        """, userId, Date.valueOf(vnDay));
        if (rows.isEmpty()) {
            return new DailyWalletRow(0L, 0L, 0);
        }
        Map<String, Object> r = rows.get(0);
        long granted = ((Number) r.get("granted_tokens")).longValue();
        long spent = ((Number) r.get("spent_tokens")).longValue();
        int count = ((Number) r.get("reward_count")).intValue();
        return new DailyWalletRow(granted, spent, count);
    }

    private static String normalize(String raw, Set<String> allowed, String fallback) {
        if (raw == null) return fallback;
        String up = raw.trim().toUpperCase(Locale.ROOT);
        return allowed.contains(up) ? up : fallback;
    }

    private record DailyWalletRow(long granted, long spent, int rewardCount) {
        long remaining() {
            return Math.max(0L, granted - spent);
        }
    }
}
