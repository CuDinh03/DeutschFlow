package com.deutschflow.user.service;

import com.deutschflow.common.exception.BadRequestException;
import com.deutschflow.common.exception.RateLimitExceededException;
import com.deutschflow.common.mail.CodeMail;
import com.deutschflow.common.mail.TransactionalMail;
import com.deutschflow.common.security.JwtService;
import com.deutschflow.user.dto.DeviceVerificationChallengeResponse;
import com.deutschflow.user.entity.RefreshToken;
import com.deutschflow.user.entity.User;
import com.deutschflow.user.entity.UserTrustedDevice;
import com.deutschflow.user.mfa.MfaService;
import com.deutschflow.user.repository.UserRepository;
import com.deutschflow.user.repository.UserTrustedDeviceRepository;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.TimeUnit;

/**
 * Giới hạn tối đa {@code 3 thiết bị tin cậy / 30 ngày} cho mỗi tài khoản học viên/giáo viên.
 *
 * <ul>
 *   <li>Thiết bị đã nằm trong danh sách 30 ngày gần nhất → cho vào ngay, cập nhật {@code last_seen_at}.</li>
 *   <li>Thiết bị mới và tổng số thiết bị trong 30 ngày {@code < 3} → tự ghi nhận tin cậy, cho vào ngay (0 ma sát).</li>
 *   <li>Thiết bị mới thứ 4+ trong 30 ngày → gửi mã OTP 6 chữ số về hộp thư chính chủ; chỉ khi nhập đúng mã mới
 *       thay thế thiết bị cũ nhất và cấp phiên (chặn hiệu quả hội mua chung chia ca sáng/chiều/tối).</li>
 * </ul>
 */
@Slf4j
@Service
public class TrustedDeviceService {

    public static final String CODE_DEVICE_OTP_INVALID = "DEVICE_OTP_INVALID";
    public static final String CODE_DEVICE_OTP_EXPIRED = "DEVICE_OTP_EXPIRED";
    public static final String CODE_DEVICE_LIMIT_REACHED = "DEVICE_LIMIT_REACHED";

    private static final int OTP_TTL_MINUTES = 10;
    private static final int MAX_OTP_ATTEMPTS = 5;
    private static final long RESEND_COOLDOWN_MS = 45_000L;
    private static final SecureRandom RNG = new SecureRandom();

    private final UserTrustedDeviceRepository trustedDeviceRepository;
    private final UserRepository userRepository;
    private final JwtService jwtService;
    private final TransactionalMail transactionalMail;
    private final boolean enabled;
    private final int maxDevicesPerWindow;
    private final int windowDays;

    private static final class PendingOtp {
        final byte[] codeSha256;
        final long sentAtMs;
        int failures;

        PendingOtp(byte[] codeSha256, long sentAtMs) {
            this.codeSha256 = codeSha256;
            this.sentAtMs = sentAtMs;
        }
    }

    private final Cache<String, PendingOtp> otpStore = Caffeine.newBuilder()
            .expireAfterWrite(OTP_TTL_MINUTES, TimeUnit.MINUTES)
            .maximumSize(50_000)
            .build();

    @Autowired
    public TrustedDeviceService(
            UserTrustedDeviceRepository trustedDeviceRepository,
            UserRepository userRepository,
            JwtService jwtService,
            @Autowired(required = false) TransactionalMail transactionalMail,
            @Value("${app.security.trusted-devices.enabled:true}") boolean enabled,
            @Value("${app.security.trusted-devices.max-per-30d:3}") int maxDevicesPerWindow,
            @Value("${app.security.trusted-devices.window-days:30}") int windowDays) {
        this.trustedDeviceRepository = trustedDeviceRepository;
        this.userRepository = userRepository;
        this.jwtService = jwtService;
        this.transactionalMail = transactionalMail;
        this.enabled = enabled;
        this.maxDevicesPerWindow = Math.max(1, maxDevicesPerWindow);
        this.windowDays = Math.max(1, windowDays);
    }

    public sealed interface Decision permits Decision.Allowed, Decision.ChallengeRequired {
        record Allowed() implements Decision {}
        record ChallengeRequired(DeviceVerificationChallengeResponse challenge) implements Decision {}
    }

    public record VerifiedDevice(User user, String deviceId, String slot) {}

    @Transactional
    public Decision evaluateOrChallenge(User user, SessionContext ctx) {
        if (!enabled || user == null || user.getRole() == User.Role.ADMIN) {
            return new Decision.Allowed();
        }
        if (ctx == null || ctx.deviceId() == null || ctx.deviceId().isBlank()) {
            return new Decision.Allowed();
        }

        LocalDateTime now = LocalDateTime.now();
        LocalDateTime windowStart = now.minusDays(windowDays);

        Optional<UserTrustedDevice> existing = trustedDeviceRepository.findByUserIdAndDeviceId(user.getId(), ctx.deviceId());
        if (existing.isPresent() && !existing.get().getLastSeenAt().isBefore(windowStart)) {
            UserTrustedDevice dev = existing.get();
            dev.setLastSeenAt(now);
            dev.setLastIp(ctx.clientIp());
            if (ctx.deviceLabel() != null) dev.setDeviceLabel(ctx.deviceLabel());
            trustedDeviceRepository.save(dev);
            return new Decision.Allowed();
        }

        List<UserTrustedDevice> activeDevices =
                trustedDeviceRepository.findActiveInWindowOrderByOldest(user.getId(), windowStart);

        if (activeDevices.size() < maxDevicesPerWindow) {
            upsertTrustedDevice(user.getId(), ctx.deviceId(), ctx.slot(), ctx.deviceLabel(), ctx.clientIp(), now, existing.orElse(null));
            return new Decision.Allowed();
        }

        // Chạm trần > 3 thiết bị tin cậy trong 30 ngày!
        if (!ctx.deviceOtpCapable()) {
            throw new BadRequestException(
                    "Tài khoản đã đăng nhập đủ " + maxDevicesPerWindow
                            + " thiết bị trong " + windowDays
                            + " ngày qua. Vui lòng xác minh thiết bị trên trình duyệt web (mydeutschflow.com) hoặc cập nhật ứng dụng mới nhất.",
                    CODE_DEVICE_LIMIT_REACHED);
        }

        issueAndSendOtp(user, ctx.deviceId(), false);
        String challengeToken = jwtService.generateDeviceOtpChallengeToken(user.getId(), ctx.deviceId(), ctx.slot());
        log.info("[TrustedDevice] Yêu cầu OTP email thiết bị thứ {}+ cho userId={} slot={}",
                activeDevices.size() + 1, user.getId(), ctx.slot());
        return new Decision.ChallengeRequired(new DeviceVerificationChallengeResponse(
                true,
                challengeToken,
                MfaService.emailHint(user.getEmail()),
                maxDevicesPerWindow
        ));
    }

    public void resendOtp(String challengeToken) {
        ChallengeClaims parsed = parseChallengeToken(challengeToken);
        User user = userRepository.findById(parsed.userId())
                .orElseThrow(() -> new BadRequestException("Phiên xác minh thiết bị không hợp lệ.", CODE_DEVICE_OTP_EXPIRED));
        issueAndSendOtp(user, parsed.deviceId(), true);
    }

    @Transactional
    public VerifiedDevice verifyOtpAndTrustDevice(String challengeToken, String rawCode,
                                                  String deviceLabel, String clientIp) {
        ChallengeClaims parsed = parseChallengeToken(challengeToken);
        String normalizedCode = rawCode == null ? "" : rawCode.replaceAll("\\s+", "");
        if (!normalizedCode.matches("^\\d{6}$")) {
            throw new BadRequestException("Mã xác minh gồm đúng 6 chữ số.", CODE_DEVICE_OTP_INVALID);
        }

        String key = otpKey(parsed.userId(), parsed.deviceId());
        PendingOtp pending = otpStore.getIfPresent(key);
        if (pending == null) {
            throw new BadRequestException("Mã xác minh đã hết hạn. Vui lòng bấm Gửi lại mã.", CODE_DEVICE_OTP_EXPIRED);
        }

        synchronized (pending) {
            if (pending.failures >= MAX_OTP_ATTEMPTS) {
                otpStore.invalidate(key);
                throw new RateLimitExceededException("Bạn đã nhập sai mã quá nhiều lần. Vui lòng bấm Gửi lại mã.", 60);
            }
            if (!MessageDigest.isEqual(pending.codeSha256, sha256(normalizedCode))) {
                pending.failures += 1;
                throw new BadRequestException("Mã xác minh không đúng.", CODE_DEVICE_OTP_INVALID);
            }
            otpStore.invalidate(key);
        }

        User user = userRepository.findById(parsed.userId())
                .orElseThrow(() -> new BadRequestException("Tài khoản không tồn tại.", CODE_DEVICE_OTP_EXPIRED));

        LocalDateTime now = LocalDateTime.now();
        LocalDateTime windowStart = now.minusDays(windowDays);
        List<UserTrustedDevice> active =
                trustedDeviceRepository.findActiveInWindowOrderByOldest(user.getId(), windowStart);

        // Giữ tối đa maxDevicesPerWindow thiết bị: đẩy thiết bị lâu không dùng nhất ra khỏi danh sách tin cậy.
        int excess = (active.size() + 1) - maxDevicesPerWindow;
        for (int i = 0; i < excess && i < active.size(); i++) {
            UserTrustedDevice candidate = active.get(i);
            if (!candidate.getDeviceId().equals(parsed.deviceId())) {
                trustedDeviceRepository.delete(candidate);
            }
        }

        Optional<UserTrustedDevice> existing =
                trustedDeviceRepository.findByUserIdAndDeviceId(user.getId(), parsed.deviceId());
        upsertTrustedDevice(user.getId(), parsed.deviceId(), parsed.slot(), deviceLabel, clientIp, now, existing.orElse(null));
        log.info("[TrustedDevice] Đã xác minh OTP và ghi nhận thiết bị mới cho userId={} slot={}", user.getId(), parsed.slot());
        return new VerifiedDevice(user, parsed.deviceId(), parsed.slot());
    }

    private void upsertTrustedDevice(Long userId, String deviceId, String slot, String label, String ip,
                                     LocalDateTime now, UserTrustedDevice existing) {
        UserTrustedDevice entity = existing != null ? existing : UserTrustedDevice.builder()
                .userId(userId)
                .deviceId(deviceId)
                .firstTrustedAt(now)
                .build();
        entity.setSlot(slot != null ? slot : RefreshToken.SLOT_WEB);
        entity.setDeviceLabel(label);
        entity.setLastIp(ip);
        entity.setLastSeenAt(now);
        trustedDeviceRepository.save(entity);
    }

    private void issueAndSendOtp(User user, String deviceId, boolean enforceCooldown) {
        String key = otpKey(user.getId(), deviceId);
        PendingOtp existing = otpStore.getIfPresent(key);
        long nowMs = System.currentTimeMillis();
        if (enforceCooldown && existing != null && (nowMs - existing.sentAtMs) < RESEND_COOLDOWN_MS) {
            long waitSec = Math.max(1L, (RESEND_COOLDOWN_MS - (nowMs - existing.sentAtMs)) / 1000L);
            throw new RateLimitExceededException("Vui lòng đợi " + waitSec + " giây trước khi gửi lại mã.", (int) waitSec);
        }

        String code = String.format("%06d", RNG.nextInt(1_000_000));
        otpStore.put(key, new PendingOtp(sha256(code), nowMs));

        if (transactionalMail != null) {
            String locale = user.getLocale() != null ? user.getLocale().name() : "vi";
            var rendered = CodeMail.code(CodeMail.Purpose.DEVICE_VERIFICATION, locale, code, OTP_TTL_MINUTES);
            transactionalMail.sendRich("device-verification", user.getEmail(),
                    rendered.subject(), rendered.text(), rendered.html());
        } else {
            log.warn("[TrustedDevice] TransactionalMail chưa cấu hình — không gửi được thư OTP thiết bị cho userId={}", user.getId());
        }
    }

    /** Hỗ trợ kiểm thử đơn vị (tiêm mã biết trước không qua RNG). */
    void seedOtpForTest(long userId, String deviceId, String code) {
        otpStore.put(otpKey(userId, deviceId), new PendingOtp(sha256(code), 0L));
    }

    private record ChallengeClaims(long userId, String deviceId, String slot) {}

    private ChallengeClaims parseChallengeToken(String token) {
        if (token == null || token.isBlank()) {
            throw new BadRequestException("Thiếu mã phiên xác minh thiết bị.", CODE_DEVICE_OTP_EXPIRED);
        }
        try {
            Claims claims = jwtService.extractClaims(token.trim());
            if (!JwtService.TYP_DEVICE_OTP.equals(JwtService.tokenType(claims))) {
                throw new BadRequestException("Phiên xác minh thiết bị không hợp lệ.", CODE_DEVICE_OTP_EXPIRED);
            }
            String sub = claims.getSubject();
            if (sub == null || !sub.startsWith(JwtService.DEVICE_OTP_SUBJECT_PREFIX)) {
                throw new BadRequestException("Phiên xác minh thiết bị không hợp lệ.", CODE_DEVICE_OTP_EXPIRED);
            }
            long userId = Long.parseLong(sub.substring(JwtService.DEVICE_OTP_SUBJECT_PREFIX.length()));
            String deviceId = claims.get(JwtService.CLAIM_DEVICE_ID, String.class);
            String slot = claims.get(JwtService.CLAIM_SLOT, String.class);
            if (deviceId == null || deviceId.isBlank()) {
                throw new BadRequestException("Phiên xác minh thiết bị thiếu định danh.", CODE_DEVICE_OTP_EXPIRED);
            }
            return new ChallengeClaims(userId, deviceId, slot != null ? slot : RefreshToken.SLOT_WEB);
        } catch (JwtException | IllegalArgumentException e) {
            throw new BadRequestException("Phiên xác minh thiết bị đã hết hạn. Vui lòng đăng nhập lại.", CODE_DEVICE_OTP_EXPIRED);
        }
    }

    private static String otpKey(long userId, String deviceId) {
        return userId + ":" + deviceId;
    }

    private static byte[] sha256(String input) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
