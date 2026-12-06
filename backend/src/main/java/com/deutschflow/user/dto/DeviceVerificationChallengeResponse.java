package com.deutschflow.user.dto;

/**
 * Trả về ở HTTP 200 của {@code POST /api/auth/login} khi tài khoản đã đạt trần 3 thiết bị tin cậy / 30 ngày
 * và đăng nhập từ một thiết bị mới — bắt buộc nhập mã 6 số vừa gửi về email chính chủ.
 */
public record DeviceVerificationChallengeResponse(
        boolean deviceVerificationRequired,
        String challengeToken,
        String emailHint,
        int trustedDeviceLimit
) {}
