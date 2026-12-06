package com.deutschflow.user.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

@Entity
@Table(name = "refresh_tokens")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class RefreshToken {

    public static final String SLOT_WEB = "WEB";
    public static final String SLOT_MOBILE = "MOBILE";

    public static final String REASON_ROTATED = "ROTATED";
    public static final String REASON_SUPERSEDED = "SUPERSEDED";
    public static final String REASON_LOGOUT = "LOGOUT";
    public static final String REASON_SECURITY = "SECURITY";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false, unique = true, length = 512)
    private String token;

    @Column(name = "expires_at", nullable = false)
    private LocalDateTime expiresAt;

    @Column(nullable = false)
    @Builder.Default
    private boolean revoked = false;

    /** Khe phiên độc lập: {@code WEB} hoặc {@code MOBILE} (V390). */
    @Column(name = "slot", nullable = false, length = 16)
    @Builder.Default
    private String slot = SLOT_WEB;

    /** Định danh thiết bị bền vững gắn với phiên này (V390). */
    @Column(name = "device_id", length = 64)
    private String deviceId;

    /** Mã {@code jti} của access token 15 phút mới nhất thuộc phiên này — dùng để cắt 0 giây khi đổi máy cùng khe. */
    @Column(name = "last_access_jti", length = 64)
    private String lastAccessJti;

    /**
     * Lý do thu hồi: {@code ROTATED} (đã xoay vòng — nếu bị trình lại là dấu hiệu đánh cắp thật),
     * {@code SUPERSEDED} (bị thay thế bởi lần đăng nhập mới trên cùng khe — KHÔNG kích hoạt khoá toàn tài khoản),
     * {@code LOGOUT}, hoặc {@code SECURITY}.
     */
    @Column(name = "revoke_reason", length = 32)
    private String revokeReason;

    /**
     * Lúc phiên này qua bước 2FA (V369). NULL = phiên không qua 2FA. Refresh xoay vòng CHÉP nguyên giá trị
     * sang dòng mới (không đặt lại "bây giờ"), nên tuổi 2FA của một phiên không bao giờ được gia hạn ngầm.
     */
    @Column(name = "mfa_verified_at")
    private java.time.Instant mfaVerifiedAt;
}
