package com.deutschflow.user.dto;

/**
 * Kết quả bước mật khẩu của {@code AuthService.login}:
 * <ul>
 *   <li>{@link Session}: phiên đầy đủ;</li>
 *   <li>{@link MfaChallenge}: thử thách 2FA bắt buộc cho ADMIN;</li>
 *   <li>{@link DeviceChallenge}: thử thách OTP email khi đăng nhập vượt quá 3 thiết bị tin cậy / 30 ngày.</li>
 * </ul>
 */
public sealed interface LoginResult
        permits LoginResult.Session, LoginResult.MfaChallenge, LoginResult.DeviceChallenge {

    record Session(AuthResponse response) implements LoginResult {}

    record MfaChallenge(MfaChallengeResponse challenge) implements LoginResult {}

    record DeviceChallenge(DeviceVerificationChallengeResponse challenge) implements LoginResult {}
}
