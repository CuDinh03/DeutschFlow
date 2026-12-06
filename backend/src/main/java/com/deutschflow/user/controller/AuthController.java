package com.deutschflow.user.controller;

import com.deutschflow.common.security.PasswordPolicy;
import com.deutschflow.user.dto.AuthResponse;
import com.deutschflow.user.dto.LoginRequest;
import com.deutschflow.user.dto.LoginResult;
import com.deutschflow.user.mfa.MfaService;
import com.deutschflow.user.dto.RefreshRequest;
import com.deutschflow.user.dto.RegisterRequest;
import com.deutschflow.user.dto.UpdateLocaleRequest;
import com.deutschflow.user.entity.User;
import com.deutschflow.user.service.AuthService;
import com.deutschflow.user.service.AuthConcurrencyLimiter;
import com.deutschflow.user.service.AuthRateLimiterService;
import com.deutschflow.user.activation.AccountActivationService;
import com.deutschflow.user.service.PasswordResetService;
import com.deutschflow.user.registration.RegistrationAbuseGuard;
import com.deutschflow.user.registration.RegistrationVerificationConfig;
import com.deutschflow.user.registration.RegistrationVerificationException;
import com.deutschflow.user.registration.RegistrationVerificationService;
import io.micrometer.core.instrument.MeterRegistry;
import com.deutschflow.common.exception.BadRequestException;
import com.deutschflow.common.exception.RateLimitExceededException;
import com.deutschflow.common.security.ClientIpResolver;
import com.deutschflow.common.security.JwtAuthFilter;
import com.deutschflow.common.security.JwtService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

/**
 * Auth endpoints: login, register, refresh, logout, me.
 *
 * <p><b>Refresh token strategy (HttpOnly cookie):</b>
 * Sau login/register/refresh, backend set cookie {@code refresh_token} với flag
 * {@code HttpOnly; Secure; SameSite=Strict; Path=/api/auth}.
 * JS không thể đọc cookie này — chỉ browser tự gửi khi gọi {@code /api/auth/refresh}.
 * Body response KHÔNG còn chứa {@code refreshToken} (luôn null) để tránh rủi ro XSS.
 *
 * <p><b>Backwards compat:</b> Nếu cookie vắng mặt (client cũ), controller fallback đọc
 * {@code refreshToken} từ body request. Fallback này sẽ bị bỏ sau vài sprint.
 */
@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private static final String REFRESH_TOKEN_COOKIE = "refresh_token";
    private static final String AUTH_ACCESS_COOKIE = JwtAuthFilter.AUTH_ACCESS_COOKIE;
    private static final String AUTH_EXP_COOKIE = "auth_exp";
    private static final String AUTH_LOGGED_IN_COOKIE = "auth_logged_in";
    private static final String AUTH_ROLE_COOKIE = "auth_role";
    private static final String AUTH_ORG_ROLE_COOKIE = "auth_org_role";
    private static final String OWNER_CAPTURE_COOKIE = "df_owner_capture";

    private static final String BUSY_MESSAGE = "Server is busy. Please try again in a moment.";

    private final AuthService authService;
    private final AuthRateLimiterService authRateLimiterService;
    private final AuthConcurrencyLimiter authConcurrencyLimiter;
    private final PasswordResetService passwordResetService;
    private final AccountActivationService accountActivationService;
    private final ClientIpResolver clientIpResolver;
    private final RegistrationVerificationService registrationVerificationService;
    private final RegistrationVerificationConfig registrationVerificationConfig;
    private final MeterRegistry meterRegistry;
    private final RegistrationAbuseGuard registrationAbuseGuard;
    private final MfaService mfaService;

    /** Token widget Cloudflare Turnstile — header thay vì field body để DTO đăng ký không đổi hợp đồng. */
    static final String TURNSTILE_HEADER = "X-Turnstile-Token";

    @Value("${app.jwt.refresh-token-expiry-ms}")
    private long refreshTokenExpiryMs;

    @Value("${app.jwt.access-token-expiry-ms:900000}")
    private long accessTokenExpiryMs = 900_000L;

    @Value("${app.auth.cookie-domain:}")
    private String configuredCookieDomain = "";

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private JwtService jwtService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.deutschflow.common.security.AccessTokenRevocationService accessTokenRevocationService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.deutschflow.user.service.TrustedDeviceService trustedDeviceService;

    // ─── Public endpoints ──────────────────────────────────────────────────────

    /**
     * 201 Created — tài khoản mới, KHÔNG kiểm email (đường cũ). CHỈ mở khi công tắc mã PIN tắt
     * ({@link RegistrationVerificationConfig#legacyRegisterAllowed()}); công tắc bật ⇒ 410 "hãy cập nhật ứng
     * dụng", kể cả với app đã phát hành — luật "phải có mã hợp lệ mới tạo tài khoản" do server giữ, không tin
     * client. Kiểm TRƯỚC rate-limit và bulkhead: request bị chặn không tốn lượt, không chạy BCrypt.
     * {@code registration.legacy.blocked} đếm số lần client (thường là app cũ) còn gọi đường này.
     */
    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public AuthResponse register(@Valid @RequestBody RegisterRequest request,
                                 HttpServletRequest httpRequest,
                                 HttpServletResponse httpResponse) {
        if (!registrationVerificationConfig.legacyRegisterAllowed()) {
            meterRegistry.counter("registration.legacy.blocked").increment();
            throw new RegistrationVerificationException(
                    RegistrationVerificationException.Reason.LEGACY_REGISTER_DISABLED,
                    "Phiên bản này không còn đăng ký được. Hãy cập nhật ứng dụng hoặc đăng ký trên web.");
        }
        meterRegistry.counter("registration.legacy.used").increment();
        String ip = resolveClientIp(httpRequest);
        if (!authRateLimiterService.allowRegister(ip)) {
            throw new RateLimitExceededException(
                    "Too many registration attempts. Please try again later.",
                    authRateLimiterService.registerRetryAfterSeconds());
        }
        registrationAbuseGuard.check(request, httpRequest.getHeader(TURNSTILE_HEADER), ip,
                isMobileRequest(httpRequest));
        AuthResponse authResp = withAuthBulkhead(() -> authService.register(request));
        applySessionCookies(authResp, httpRequest, httpResponse);
        return isMobileRequest(httpRequest) ? authResp : stripRefreshToken(authResp);
    }

    // ─── Đăng ký có mã PIN (plans/2026-11-05-thiet-ke-ma-pin-xac-nhan-dang-ky.md) ──

    /**
     * 202 — đã gửi mã (hoặc, với email đã có tài khoản, đã gửi thư "bạn đã có tài khoản" — nhìn từ ngoài
     * y hệt). 501 khi công tắc tắt ⇒ client rơi về {@code /register}. 503 khi gửi thư hỏng.
     */
    @PostMapping("/register/start")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public RegistrationVerificationService.StartResult registerStart(@Valid @RequestBody RegisterRequest request,
                                                                      HttpServletRequest httpRequest) {
        if (!registrationVerificationConfig.enabled()) {
            // Trước mọi rate-limit: client mới thử đường mới rồi lùi về /register không được tốn lượt.
            throw new RegistrationVerificationException(
                    RegistrationVerificationException.Reason.DISABLED, "Xác minh email khi đăng ký chưa bật.");
        }
        String ip = resolveClientIp(httpRequest);
        if (!authRateLimiterService.allowRegister(ip)) {
            throw new RateLimitExceededException(
                    "Too many registration attempts. Please try again later.",
                    authRateLimiterService.registerRetryAfterSeconds());
        }
        if (!authRateLimiterService.allowRegistrationSend(request.email())) {
            throw new RateLimitExceededException(
                    "Too many verification emails. Please try again later.",
                    authRateLimiterService.registrationSendRetryAfterSeconds());
        }
        // Sau nhánh 501 ở trên: token Turnstile chỉ dùng được MỘT lần, nên khi công tắc mã PIN tắt thì
        // token phải còn nguyên cho lần gọi /register mà client lùi về.
        registrationAbuseGuard.check(request, httpRequest.getHeader(TURNSTILE_HEADER), ip,
                isMobileRequest(httpRequest));
        return withAuthBulkhead(() -> registrationVerificationService.start(request, ip));
    }

    /** 201 + AuthResponse + cookie refresh — đúng từng byte như {@code /register}. */
    @PostMapping("/register/verify")
    @ResponseStatus(HttpStatus.CREATED)
    public AuthResponse registerVerify(@Valid @RequestBody VerifyRegistrationRequest request,
                                       HttpServletRequest httpRequest,
                                       HttpServletResponse httpResponse) {
        String ip = resolveClientIp(httpRequest);
        if (!authRateLimiterService.allowRegistrationVerifyPerIp(ip)) {
            throw new RateLimitExceededException(
                    "Too many verification attempts. Please try again later.",
                    authRateLimiterService.registrationVerifyIpRetryAfterSeconds());
        }
        AuthResponse authResp = registrationVerificationService.verify(request.email(), request.code());
        applySessionCookies(authResp, httpRequest, httpResponse);
        return isMobileRequest(httpRequest) ? authResp : stripRefreshToken(authResp);
    }

    /** 204 luôn luôn (kể cả email lạ) — không lộ email nào đang chờ xác minh. */
    @PostMapping("/register/resend")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void registerResend(@Valid @RequestBody ResendRegistrationRequest request,
                               HttpServletRequest httpRequest) {
        if (!authRateLimiterService.allowRegistrationSend(request.email())) {
            throw new RateLimitExceededException(
                    "Too many verification emails. Please try again later.",
                    authRateLimiterService.registrationSendRetryAfterSeconds());
        }
        registrationVerificationService.resend(request.email(), resolveClientIp(httpRequest));
    }

    public record VerifyRegistrationRequest(
            @jakarta.validation.constraints.NotBlank
            @jakarta.validation.constraints.Email
            String email,
            @jakarta.validation.constraints.NotBlank
            @jakarta.validation.constraints.Pattern(regexp = "^\\d{6}$", message = "Mã gồm 6 chữ số.")
            String code
    ) {
        public VerifyRegistrationRequest {
            if (email != null) email = email.trim();
            if (code != null) code = code.trim();
        }
    }

    public record ResendRegistrationRequest(
            @jakarta.validation.constraints.NotBlank
            @jakarta.validation.constraints.Email
            String email
    ) {
        public ResendRegistrationRequest {
            if (email != null) email = email.trim();
        }
    }

    /**
     * 200 OK — mật khẩu đúng. Hai dạng body (cùng HTTP 200):
     * <ul>
     *   <li>người dùng thường: {@link AuthResponse} như trước + cookie refresh;</li>
     *   <li>ADMIN (2FA): {@link com.deutschflow.user.dto.MfaChallengeResponse}
     *       {@code {mfaRequired:true, mfaToken, enrolled, emailHint}} — KHÔNG token, KHÔNG role, KHÔNG cookie.
     *       Client đi tiếp ở {@code /api/auth/mfa/*}.</li>
     * </ul>
     */
    @PostMapping("/login")
    public ResponseEntity<Object> login(@Valid @RequestBody LoginRequest request,
                                        HttpServletRequest httpRequest,
                                        HttpServletResponse httpResponse) {
        String ip = resolveClientIp(httpRequest);
        // Per-IP budget FIRST, and before anything expensive. A login attempt costs a full BCrypt
        // hash even when the email does not exist (DaoAuthenticationProvider's timing-attack
        // mitigation hashes against a dummy for unknown users), so this guard is only worth having
        // if it short-circuits before authService.login(). The (IP + email) budget below cannot do
        // that job on its own — rotating the email mints a fresh bucket on every request.
        if (!authRateLimiterService.allowLoginPerIp(ip)) {
            throw new RateLimitExceededException(
                    "Too many login attempts. Please try again later.",
                    authRateLimiterService.loginIpRetryAfterSeconds());
        }
        if (!authRateLimiterService.allow(ip, request.email())) {
            throw new RateLimitExceededException(
                    "Too many login attempts. Please try again later.",
                    authRateLimiterService.retryAfterSeconds());
        }
        com.deutschflow.user.service.SessionContext sessionCtx =
                com.deutschflow.user.service.SessionContext.fromRequest(httpRequest, ip);
        LoginResult result = withAuthBulkhead(() -> authService.login(request, sessionCtx));
        if (result instanceof LoginResult.MfaChallenge challenge) {
            return ResponseEntity.ok(challenge.challenge());
        }
        applyDeviceIdCookieIfWeb(sessionCtx, httpRequest, httpResponse);
        if (result instanceof LoginResult.DeviceChallenge deviceChallenge) {
            return ResponseEntity.ok(deviceChallenge.challenge());
        }
        AuthResponse authResp = ((LoginResult.Session) result).response();
        applySessionCookies(authResp, httpRequest, httpResponse);
        // Native mobile clients cannot use HttpOnly cookies cross-origin.
        // They send X-Platform header and receive the refresh token in the body instead.
        return ResponseEntity.ok(isMobileRequest(httpRequest) ? authResp : stripRefreshToken(authResp));
    }

    // ─── Xác minh OTP thiết bị mới khi vượt trần 3 thiết bị tin cậy / 30 ngày ──────────────────────────

    public record DeviceVerifyRequest(
            @jakarta.validation.constraints.NotBlank String challengeToken,
            @jakarta.validation.constraints.NotBlank
            @jakarta.validation.constraints.Pattern(regexp = "^\\s*\\d{6}\\s*$", message = "Mã gồm 6 chữ số.")
            String code
    ) {}

    public record DeviceResendRequest(
            @jakarta.validation.constraints.NotBlank String challengeToken
    ) {}

    @PostMapping("/device/verify")
    public AuthResponse verifyDeviceOtp(@Valid @RequestBody DeviceVerifyRequest request,
                                        HttpServletRequest httpRequest,
                                        HttpServletResponse httpResponse) {
        String ip = guardMfaIp(httpRequest);
        if (trustedDeviceService == null) {
            throw new BadRequestException("Chức năng xác minh thiết bị chưa sẵn sàng.");
        }
        com.deutschflow.user.service.SessionContext ctx =
                com.deutschflow.user.service.SessionContext.fromRequest(httpRequest, ip);
        var verified = trustedDeviceService.verifyOtpAndTrustDevice(
                request.challengeToken(), request.code(), ctx.deviceLabel(), ip);
        AuthResponse authResp = authService.completeDeviceOtpLogin(verified);
        applyDeviceIdCookieIfWeb(
                new com.deutschflow.user.service.SessionContext(verified.slot(), verified.deviceId(), ctx.deviceLabel(), ip, true, true),
                httpRequest, httpResponse);
        applySessionCookies(authResp, httpRequest, httpResponse);
        return isMobileRequest(httpRequest) ? authResp : stripRefreshToken(authResp);
    }

    @PostMapping("/device/resend")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void resendDeviceOtp(@Valid @RequestBody DeviceResendRequest request,
                                HttpServletRequest httpRequest) {
        guardMfaIp(httpRequest);
        if (trustedDeviceService != null) {
            trustedDeviceService.resendOtp(request.challengeToken());
        }
    }

    // ─── Xác thực hai lớp cho ADMIN (công khai — xác thực bằng mfaToken trong body) ───────────────────

    public record MfaTokenRequest(
            @jakarta.validation.constraints.NotBlank String mfaToken
    ) {}

    public record MfaEnrollStartRequest(
            @jakarta.validation.constraints.NotBlank String mfaToken,
            @jakarta.validation.constraints.NotBlank
            @jakarta.validation.constraints.Pattern(regexp = "^\\s*\\d{6}\\s*$", message = "Mã gồm 6 chữ số.")
            String emailCode
    ) {}

    public record MfaConfirmRequest(
            @jakarta.validation.constraints.NotBlank String mfaToken,
            @jakarta.validation.constraints.NotBlank String code
    ) {}

    /** Đúng MỘT trong {@code code} (TOTP 6 số) và {@code recoveryCode}. */
    public record MfaVerifyRequest(
            @jakarta.validation.constraints.NotBlank String mfaToken,
            String code,
            String recoveryCode
    ) {}

    /** 202 — đã gửi mã 6 số tới email của tài khoản (lần bật 2FA đầu tiên). */
    @PostMapping("/mfa/email-code")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public MfaService.EmailCodeSent mfaEmailCode(@Valid @RequestBody MfaTokenRequest request,
                                                 HttpServletRequest httpRequest) {
        guardMfaIp(httpRequest);
        return mfaService.sendEmailCode(request.mfaToken());
    }

    /** 200 — {@code {otpauthUri, secretBase32, mfaToken}}: token thử thách MỚI thay token cũ (đã bị đốt). */
    @PostMapping("/mfa/enroll/start")
    public MfaService.EnrollmentStart mfaEnrollStart(@Valid @RequestBody MfaEnrollStartRequest request,
                                                     HttpServletRequest httpRequest) {
        String ip = guardMfaIp(httpRequest);
        return mfaService.beginEnrollment(request.mfaToken(), request.emailCode(), ip);
    }

    /** 200 — {@code {recoveryCodes:[10 mã], session: AuthResponse}} + cookie refresh như đăng nhập. */
    @PostMapping("/mfa/enroll/confirm")
    public Map<String, Object> mfaEnrollConfirm(@Valid @RequestBody MfaConfirmRequest request,
                                                HttpServletRequest httpRequest,
                                                HttpServletResponse httpResponse) {
        String ip = guardMfaIp(httpRequest);
        MfaService.EnrollmentResult result = mfaService.confirmEnrollment(request.mfaToken(), request.code(), ip);
        AuthResponse session = result.session();
        applySessionCookies(session, httpRequest, httpResponse);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("recoveryCodes", List.copyOf(result.recoveryCodes()));
        body.put("session", isMobileRequest(httpRequest) ? session : stripRefreshToken(session));
        return body;
    }

    /** 200 — {@link AuthResponse} + cookie refresh, y như đăng nhập thường. */
    @PostMapping("/mfa/verify")
    public AuthResponse mfaVerify(@Valid @RequestBody MfaVerifyRequest request,
                                  HttpServletRequest httpRequest,
                                  HttpServletResponse httpResponse) {
        String ip = guardMfaIp(httpRequest);
        AuthResponse session = mfaService.verify(request.mfaToken(), request.code(), request.recoveryCode(), ip).session();
        applySessionCookies(session, httpRequest, httpResponse);
        return isMobileRequest(httpRequest) ? session : stripRefreshToken(session);
    }

    /**
     * Trần thô theo IP dùng chung ngân sách đăng nhập (100/phút) — chặn dội request. Dò mã thì đã có ngân sách
     * LẦN SAI riêng (5 / 15 phút theo người dùng và theo IP) trong {@link MfaService}.
     */
    private String guardMfaIp(HttpServletRequest httpRequest) {
        String ip = resolveClientIp(httpRequest);
        if (!authRateLimiterService.allowLoginPerIp(ip)) {
            throw new RateLimitExceededException(
                    "Too many login attempts. Please try again later.",
                    authRateLimiterService.loginIpRetryAfterSeconds());
        }
        return ip;
    }

    /**
     * 200 OK — cấp access token mới từ refresh token.
     *
     * <p>Ưu tiên đọc token từ HttpOnly cookie {@code refresh_token}.
     * Fallback body {@code refreshToken} (tương thích client cũ).
     */
    @PostMapping("/refresh")
    public AuthResponse refresh(
            @CookieValue(name = REFRESH_TOKEN_COOKIE, required = false) String cookieToken,
            @RequestBody(required = false) RefreshRequest bodyRequest,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse) {

        String ip = resolveClientIp(httpRequest);
        if (!authRateLimiterService.allowRefresh(ip)) {
            throw new RateLimitExceededException(
                    "Too many refresh attempts. Please try again later.",
                    authRateLimiterService.refreshRetryAfterSeconds());
        }

        // Cookie ưu tiên; body là fallback cho client cũ
        String token = (cookieToken != null && !cookieToken.isBlank())
                ? cookieToken
                : (bodyRequest != null ? bodyRequest.refreshToken() : null);

        if (token == null || token.isBlank()) {
            throw new BadRequestException("Refresh token is required");
        }

        AuthResponse authResp = authService.refresh(token);
        applySessionCookies(authResp, httpRequest, httpResponse);
        return isMobileRequest(httpRequest) ? authResp : stripRefreshToken(authResp);
    }

    // ─── Authenticated endpoints ───────────────────────────────────────────────

    /** 204 No Content — đăng xuất đúng khe hiện tại (Web không đá Mobile và ngược lại), thu hồi ngay jti và xóa cookie. */
    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(@AuthenticationPrincipal User user,
                       HttpServletRequest httpRequest,
                       HttpServletResponse httpResponse) {
        if (accessTokenRevocationService != null) {
            Object claimsAttr = httpRequest.getAttribute(com.deutschflow.common.security.AuthTokenAttributes.CLAIMS);
            if (claimsAttr instanceof io.jsonwebtoken.Claims claims && claims.getId() != null) {
                accessTokenRevocationService.revokeJti(claims.getId());
            }
        }
        String slot = isMobileRequest(httpRequest)
                ? com.deutschflow.user.entity.RefreshToken.SLOT_MOBILE
                : com.deutschflow.user.entity.RefreshToken.SLOT_WEB;
        authService.logoutSlot(user.getId(), slot);
        if (!isMobileRequest(httpRequest)) {
            clearSessionCookies(httpRequest, httpResponse);
        }
    }

    /** 200 OK — thông tin user hiện tại (kèm tự gia hạn thẻ df_owner_capture cho trình duyệt của ADMIN). */
    @GetMapping("/me")
    public AuthResponse me(@AuthenticationPrincipal User user,
                           HttpServletRequest httpRequest,
                           HttpServletResponse httpResponse) {
        AuthResponse resp = authService.me(user);
        if (user != null && user.getRole() == User.Role.ADMIN && !isMobileRequest(httpRequest)) {
            maybeSetOwnerCaptureCookie(user.getEmail(), user.getId(), httpRequest, httpResponse);
        }
        return resp;
    }

    /** 200 OK — cập nhật ngôn ngữ giao diện (vi | en | de). */
    @PatchMapping("/me/locale")
    public AuthResponse patchLocale(@AuthenticationPrincipal User user,
                                    @Valid @RequestBody UpdateLocaleRequest request,
                                    HttpServletRequest httpRequest,
                                    HttpServletResponse httpResponse) {
        com.deutschflow.user.service.SessionContext ctx =
                com.deutschflow.user.service.SessionContext.fromRequest(httpRequest, resolveClientIp(httpRequest));
        AuthResponse resp = authService.updateLocale(user, request.locale(), ctx);
        applySessionCookies(resp, httpRequest, httpResponse);
        return isMobileRequest(httpRequest) ? resp : stripRefreshToken(resp);
    }

    // ─── Password reset (unauthenticated) ─────────────────────────────────────

    /**
     * POST /api/auth/forgot-password
     * Request a 6-digit OTP sent to the given email. Always returns 204 to prevent
     * email enumeration. Rate-limited per (IP + email) to block email-bombing.
     */
    @PostMapping("/forgot-password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void forgotPassword(@Valid @RequestBody ForgotPasswordRequest req,
                               HttpServletRequest httpRequest) {
        String ip = resolveClientIp(httpRequest);
        if (!authRateLimiterService.allowPasswordReset(ip, req.email())) {
            throw new RateLimitExceededException(
                    "Too many password reset requests. Please try again later.",
                    authRateLimiterService.passwordResetRetryAfterSeconds());
        }
        passwordResetService.requestReset(req.email());
    }

    /**
     * POST /api/auth/reset-password
     * Verifies the OTP and updates the password. Returns 204 on success.
     * Rate-limited per (IP + email) to block brute-forcing the 6-digit OTP.
     */
    @PostMapping("/reset-password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void resetPassword(@Valid @RequestBody ResetPasswordRequest req,
                              HttpServletRequest httpRequest) {
        String ip = resolveClientIp(httpRequest);
        if (!authRateLimiterService.allowPasswordReset(ip, req.email())) {
            throw new RateLimitExceededException(
                    "Too many password reset attempts. Please try again later.",
                    authRateLimiterService.passwordResetRetryAfterSeconds());
        }
        PasswordPolicy.requireStrongEnough(req.newPassword());
        passwordResetService.resetPassword(req.email(), req.code(), req.newPassword());
        if (accessTokenRevocationService != null) {
            accessTokenRevocationService.revokeAllIssuedBefore(req.email(), java.time.Instant.now());
        }
    }

    // ─── Kích hoạt tài khoản do trung tâm tạo (unauthenticated, Q-09) ─────────

    /**
     * GET /api/auth/activate?token=…
     * Liên kết này còn dùng được không. Trả 200 kể cả khi token vô nghĩa ({@code state=UNKNOWN}) —
     * đây là màn hình người dùng mở từ email, một mã 4xx ở đây chỉ làm client phải đoán.
     *
     * <p><b>Rate-limit khoá theo TOKEN, không theo email và không theo IP thuần.</b> Cả một lớp pilot
     * thường ngồi cùng một mạng của trung tâm, tức cùng MỘT địa chỉ IP công cộng: khoá theo IP (hay
     * theo một chuỗi cố định như {@code "activate"}) là 20 em chia nhau 5 lượt/15 phút — em thứ ba
     * bấm liên kết của mình sẽ nhận 429. Khoá theo token cho mỗi liên kết một hạn mức riêng.
     * Việc này KHÔNG làm yếu đi chỗ nào: token là 32 byte ngẫu nhiên, dò nó không phải thứ hạn mức
     * ngăn được, và hạn mức ở đây chỉ để chặn lạm dụng tài nguyên trên MỘT liên kết.
     */
    @GetMapping("/activate")
    public AccountActivationService.Preview activationPreview(@RequestParam("token") String token,
                                                              HttpServletRequest httpRequest) {
        String ip = resolveClientIp(httpRequest);
        if (!authRateLimiterService.allowPasswordReset(ip, activationRateKey(token))) {
            throw new RateLimitExceededException(
                    "Too many activation attempts. Please try again later.",
                    authRateLimiterService.passwordResetRetryAfterSeconds());
        }
        return accountActivationService.preview(token);
    }

    /**
     * POST /api/auth/activate
     * Đặt mật khẩu lần đầu và đốt liên kết. 204 khi xong; 400 khi liên kết hỏng/hết hạn/đã dùng.
     */
    @PostMapping("/activate")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void activate(@Valid @RequestBody ActivateAccountRequest req,
                         HttpServletRequest httpRequest) {
        String ip = resolveClientIp(httpRequest);
        if (!authRateLimiterService.allowPasswordReset(ip, activationRateKey(req.token()))) {
            throw new RateLimitExceededException(
                    "Too many activation attempts. Please try again later.",
                    authRateLimiterService.passwordResetRetryAfterSeconds());
        }
        PasswordPolicy.requireStrongEnough(req.newPassword());
        accountActivationService.activate(req.token(), req.newPassword());
    }

    /**
     * Khoá hạn mức của MỘT liên kết kích hoạt. Tiền tố {@code activate:} để không đụng không gian
     * khoá của đường đặt lại mật khẩu (khoá bên đó là địa chỉ email).
     */
    private static String activationRateKey(String token) {
        return "activate:" + (token == null ? "" : token.trim());
    }

    public record ActivateAccountRequest(
            @jakarta.validation.constraints.NotBlank(message = "Thiếu liên kết kích hoạt")
            String token,
            @jakarta.validation.constraints.NotBlank(message = "Mật khẩu là bắt buộc")
            String newPassword
    ) {}

    public record ForgotPasswordRequest(
            @jakarta.validation.constraints.NotBlank
            @jakarta.validation.constraints.Email
            String email
    ) {}

    public record ResetPasswordRequest(
            @jakarta.validation.constraints.NotBlank
            @jakarta.validation.constraints.Email
            String email,
            @jakarta.validation.constraints.NotBlank
            @jakarta.validation.constraints.Size(min = 6, max = 6)
            String code,
            @jakarta.validation.constraints.NotBlank
            String newPassword
    ) {}

    // ─── Cookie helpers ────────────────────────────────────────────────────────

    /**
     * Đặt refresh token vào HttpOnly cookie.
     *
     * <ul>
     *   <li>{@code HttpOnly} — JS không đọc được; ngăn XSS đánh cắp.</li>
     *   <li>{@code Secure} — chỉ gửi qua HTTPS.</li>
     *   <li>{@code SameSite=Strict} — chặn CSRF: cookie không được gửi trong cross-site request.</li>
     *   <li>{@code Path=/api/auth} — cookie chỉ đính kèm vào auth endpoints, không phải mọi request.</li>
     * </ul>
     */
    private void setRefreshTokenCookie(String refreshToken, HttpServletResponse response) {
        if (refreshToken == null) return;
        ResponseCookie cookie = ResponseCookie.from(REFRESH_TOKEN_COOKIE, refreshToken)
                .httpOnly(true)
                .secure(true)
                .sameSite("Strict")
                .path("/api/auth")
                .maxAge(Duration.ofMillis(refreshTokenExpiryMs))
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    /** Xóa cookie refresh token (maxAge=0 để browser discard ngay). */
    private void clearRefreshTokenCookie(HttpServletResponse response) {
        ResponseCookie cookie = ResponseCookie.from(REFRESH_TOKEN_COOKIE, "")
                .httpOnly(true)
                .secure(true)
                .sameSite("Strict")
                .path("/api/auth")
                .maxAge(0)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    private String resolveSharedCookieDomain(HttpServletRequest request) {
        if (configuredCookieDomain != null && !configuredCookieDomain.isBlank()) {
            return configuredCookieDomain.trim();
        }
        if (request == null) return null;
        String host = request.getServerName();
        if (host == null) return null;
        String lower = host.trim().toLowerCase(java.util.Locale.ROOT);
        if (lower.equals("mydeutschflow.com") || lower.endsWith(".mydeutschflow.com")) {
            return ".mydeutschflow.com";
        }
        return null;
    }

    private static boolean isSecureRequest(HttpServletRequest request, String sharedDomain) {
        if (sharedDomain != null) return true;
        if (request == null) return true;
        return request.isSecure() || "https".equalsIgnoreCase(request.getHeader("X-Forwarded-Proto"));
    }

    private static ResponseCookie buildWebCookie(String name, String value, boolean httpOnly,
                                                 boolean secure, String domain, Duration maxAge) {
        ResponseCookie.ResponseCookieBuilder b = ResponseCookie.from(name, value == null ? "" : value)
                .httpOnly(httpOnly)
                .secure(secure)
                .sameSite("Lax")
                .path("/")
                .maxAge(maxAge);
        if (domain != null && !domain.isBlank()) {
            b.domain(domain);
        }
        return b.build();
    }

    private void applySessionCookies(AuthResponse authResp, HttpServletRequest request, HttpServletResponse response) {
        setRefreshTokenCookie(authResp.refreshToken(), response);
        if (isMobileRequest(request)) return;

        String domain = resolveSharedCookieDomain(request);
        boolean secure = isSecureRequest(request, domain);
        long accessMs = jwtService != null && jwtService.getAccessTokenExpiryMs() > 0
                ? jwtService.getAccessTokenExpiryMs()
                : (accessTokenExpiryMs > 0 ? accessTokenExpiryMs : 900_000L);
        Duration accessTtl = Duration.ofMillis(accessMs);
        Duration sessionTtl = Duration.ofMillis(refreshTokenExpiryMs > 0 ? refreshTokenExpiryMs : 7L * 24 * 3_600_000L);
        long expEpochMs = System.currentTimeMillis() + accessMs;

        if (authResp.accessToken() != null && !authResp.accessToken().isBlank()) {
            response.addHeader(HttpHeaders.SET_COOKIE,
                    buildWebCookie(AUTH_ACCESS_COOKIE, authResp.accessToken(), true, secure, domain, accessTtl).toString());
            response.addHeader(HttpHeaders.SET_COOKIE,
                    buildWebCookie(AUTH_EXP_COOKIE, String.valueOf(expEpochMs), false, secure, domain, sessionTtl).toString());
        }
        response.addHeader(HttpHeaders.SET_COOKIE,
                buildWebCookie(AUTH_LOGGED_IN_COOKIE, "1", false, secure, domain, sessionTtl).toString());
        if (authResp.role() != null && !authResp.role().isBlank()) {
            response.addHeader(HttpHeaders.SET_COOKIE,
                    buildWebCookie(AUTH_ROLE_COOKIE, authResp.role().trim().toUpperCase(java.util.Locale.ROOT), false, secure, domain, sessionTtl).toString());
        }
        response.addHeader(HttpHeaders.SET_COOKIE,
                buildWebCookie(AUTH_ORG_ROLE_COOKIE,
                        authResp.orgRole() != null ? authResp.orgRole().trim().toUpperCase(java.util.Locale.ROOT) : "",
                        false, secure, domain, sessionTtl).toString());

        if ("ADMIN".equalsIgnoreCase(authResp.role())) {
            maybeSetOwnerCaptureCookie(authResp.email(), authResp.userId(), request, response);
        }
    }

    private void applyDeviceIdCookieIfWeb(com.deutschflow.user.service.SessionContext ctx,
                                          HttpServletRequest request,
                                          HttpServletResponse response) {
        if (ctx == null || isMobileRequest(request) || ctx.deviceId() == null || response == null) return;
        String domain = resolveSharedCookieDomain(request);
        boolean secure = isSecureRequest(request, domain);
        // Cookie định danh thiết bị tin cậy 400 ngày (HttpOnly để JS không xoá/giả mạo; giữ qua /logout để đăng nhập lại không tốn thêm slot thiết bị).
        response.addHeader(HttpHeaders.SET_COOKIE,
                buildWebCookie(com.deutschflow.user.service.SessionContext.DEVICE_ID_COOKIE,
                        ctx.deviceId(), true, secure, domain, Duration.ofDays(400)).toString());
    }

    private void maybeSetOwnerCaptureCookie(String email, Long userId,
                                            HttpServletRequest request, HttpServletResponse response) {
        if (jwtService == null) return;
        String domain = resolveSharedCookieDomain(request);
        boolean secure = isSecureRequest(request, domain);
        String ownerToken = jwtService.generateOwnerCaptureToken(email, userId);
        response.addHeader(HttpHeaders.SET_COOKIE,
                buildWebCookie(OWNER_CAPTURE_COOKIE, ownerToken, true, secure, domain,
                        Duration.ofMillis(JwtService.OWNER_CAPTURE_TTL_MS)).toString());
    }

    private void clearSessionCookies(HttpServletRequest request, HttpServletResponse response) {
        clearRefreshTokenCookie(response);
        String domain = resolveSharedCookieDomain(request);
        boolean secure = isSecureRequest(request, domain);
        // Xoá cả biến thể domain dùng chung (.mydeutschflow.com) lẫn host-only (dọn cookie cũ trước đợt HttpOnly).
        for (String d : new String[]{domain, null}) {
            response.addHeader(HttpHeaders.SET_COOKIE, buildWebCookie(AUTH_ACCESS_COOKIE, "", true, secure, d, Duration.ZERO).toString());
            response.addHeader(HttpHeaders.SET_COOKIE, buildWebCookie(AUTH_EXP_COOKIE, "", false, secure, d, Duration.ZERO).toString());
            response.addHeader(HttpHeaders.SET_COOKIE, buildWebCookie(AUTH_LOGGED_IN_COOKIE, "", false, secure, d, Duration.ZERO).toString());
            response.addHeader(HttpHeaders.SET_COOKIE, buildWebCookie(AUTH_ROLE_COOKIE, "", false, secure, d, Duration.ZERO).toString());
            response.addHeader(HttpHeaders.SET_COOKIE, buildWebCookie(AUTH_ORG_ROLE_COOKIE, "", false, secure, d, Duration.ZERO).toString());
        }
    }

    /**
     * Trả về AuthResponse không kèm refreshToken trong body.
     * Refresh token đã được set vào HttpOnly cookie — không để JS đọc được.
     */
    private static AuthResponse stripRefreshToken(AuthResponse resp) {
        return new AuthResponse(
                resp.accessToken(),
                null,           // refreshToken removed from body — now in HttpOnly cookie
                resp.userId(),
                resp.email(),
                resp.displayName(),
                resp.role(),
                resp.locale(),
                resp.learningTargetLevel(),
                resp.industry(),
                resp.orgId(),
                resp.orgRole(),
                resp.avatarUrl()
        );
    }

    // ─── Utility ──────────────────────────────────────────────────────────────

    /** True when the request comes from the Capacitor iOS/Android native app. */
    private static boolean isMobileRequest(HttpServletRequest request) {
        String platform = request.getHeader("X-Platform");
        return platform != null && (platform.equalsIgnoreCase("ios") || platform.equalsIgnoreCase("android"));
    }

    /**
     * Chạy phần đắt (BCrypt) bên trong bulkhead.
     *
     * <p>Rate-limit theo IP ở trên chặn kẻ tấn công ĐƠN LẺ. Nó không chặn được tấn công phân tán:
     * mười nghìn IP mỗi cái một request/giây thì không IP nào chạm ngưỡng, nhưng tổng lại lấp kín
     * cả 48 Tomcat thread bằng BCrypt và kéo sập luôn những endpoint chẳng liên quan gì tới auth.
     * Bulkhead khoanh thiệt hại: quá tải thì auth trả 429, phần còn lại của app vẫn còn thread chạy.
     *
     * <p>release() nằm trong finally — rò rỉ một permit là khoá cứng auth vĩnh viễn cho tới lần
     * restart sau, nên đây là chỗ không được phép sai.
     */
    private <T> T withAuthBulkhead(Supplier<T> expensive) {
        boolean acquired;
        try {
            acquired = authConcurrencyLimiter.tryAcquire();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new RateLimitExceededException(
                    BUSY_MESSAGE, authConcurrencyLimiter.retryAfterSeconds());
        }
        if (!acquired) {
            throw new RateLimitExceededException(
                    BUSY_MESSAGE, authConcurrencyLimiter.retryAfterSeconds());
        }
        try {
            return expensive.get();
        } finally {
            authConcurrencyLimiter.release();
        }
    }

    /** Uỷ quyền cho {@link ClientIpResolver} — logic chống giả mạo X-Forwarded-For chỉ nên có MỘT bản. */
    private String resolveClientIp(HttpServletRequest request) {
        return clientIpResolver.resolve(request);
    }
}
