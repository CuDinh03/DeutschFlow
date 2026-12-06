package com.deutschflow.common.config;

import com.deutschflow.common.security.ActiveStudyLockFilter;
import com.deutschflow.common.security.CookieCsrfOriginFilter;
import com.deutschflow.common.security.JwtAuthFilter;
import com.deutschflow.common.security.MaintenanceModeFilter;
import com.deutschflow.common.security.PrometheusScrapeTokenFilter;
import com.deutschflow.common.security.SecurityExceptionLoggingHandler;
import jakarta.servlet.DispatcherType;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.http.HttpMethod;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.security.web.header.writers.StaticHeadersWriter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

import java.util.Arrays;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthFilter jwtAuthFilter;
    private final MaintenanceModeFilter maintenanceModeFilter;
    private final PrometheusScrapeTokenFilter prometheusScrapeTokenFilter;
    private final UserDetailsService userDetailsService; // inject từ UserDetailsServiceConfig
    private final Environment environment;
    private final SecurityExceptionLoggingHandler securityExceptionLoggingHandler;
    private final com.deutschflow.admin.support.SupportSessionReadOnlyFilter supportSessionReadOnlyFilter;
    private final CookieCsrfOriginFilter cookieCsrfOriginFilter;
    private final ActiveStudyLockFilter activeStudyLockFilter;

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        boolean isLocalProfile = Arrays.stream(environment.getActiveProfiles())
                .anyMatch(p -> p.equalsIgnoreCase("local") || p.equalsIgnoreCase("dev") || p.equalsIgnoreCase("test"));

        return http
                // Stateless JSON API: clients send Bearer JWT. If you add cookie-based sessions, re-enable CSRF
                // or use token-based CSRF and strict SameSite cookies.
                .csrf(AbstractHttpConfigurer::disable)
                .cors(c -> {})
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .exceptionHandling(e -> e
                        .accessDeniedHandler(securityExceptionLoggingHandler.accessDeniedHandler())
                        .authenticationEntryPoint(securityExceptionLoggingHandler.authenticationEntryPoint()))
                .headers(h -> h
                        .frameOptions(f -> f.deny())
                        .referrerPolicy(r -> r.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER))
                        .contentSecurityPolicy(csp -> csp.policyDirectives(
                                "default-src 'none'; " +
                                "frame-ancestors 'none'; " +
                                "base-uri 'none'; " +
                                "form-action 'none'"))
                        // HSTS (BE-1, đo 07/09/2026: api.mydeutschflow.com THIẾU hẳn header này — preload
                        // của apex chỉ cứu nếu domain thật sự nằm trong preload list của browser). Dùng
                        // StaticHeadersWriter thay httpStrictTransportSecurity(): writer mặc định chỉ ghi
                        // khi request.isSecure(), mà sau nginx terminate TLS thì isSecure()=false nên header
                        // không bao giờ ra. Ghi tĩnh vô điều kiện là an toàn — browser bỏ qua HSTS nhận qua
                        // http thường. KHÔNG preload ở đây (preload là chuyện của apex, đã có).
                        // Phải đứng TRƯỚC permissionsPolicy(): kiểu trả về của permissionsPolicy là
                        // PermissionsPolicyConfig, chaining sau nó không còn thấy addHeaderWriter.
                        .addHeaderWriter(new StaticHeadersWriter(
                                "Strict-Transport-Security", "max-age=31536000; includeSubDomains"))
                        .permissionsPolicy(p -> p.policy("geolocation=(), microphone=(), camera=()"))
                )
                .authorizeHttpRequests(auth -> {
                        // ASYNC: SSE/async continuations reuse SecurityContext from the initial request.
                        // ERROR: Spring forwards to /error on unhandled exceptions — must permitAll or the
                        // security filter returns 401 instead of the actual error response, masking root causes.
                        auth.dispatcherTypeMatchers(DispatcherType.ASYNC, DispatcherType.ERROR).permitAll();
                        // Auth endpoints: login, register, refresh, forgot-password, and reset-password are public
                        auth.requestMatchers("/api/auth/login", "/api/auth/register", "/api/auth/refresh", "/api/auth/forgot-password", "/api/auth/reset-password").permitAll();
                        // Q-09: đặt mật khẩu lần đầu cho tài khoản trung tâm tạo từ CSV. Người gọi
                        // chưa từng đăng nhập nên không thể có token — bí mật nằm ở chính liên kết,
                        // và cả hai đường đều đi qua bộ đếm rate-limit của đường đặt lại mật khẩu.
                        auth.requestMatchers("/api/auth/activate").permitAll();
                        // Mã PIN xác nhận đăng ký (thiết kế 05/11): người gọi chưa có tài khoản. Hạn mức
                        // riêng theo email + theo IP nằm ở AuthController.
                        auth.requestMatchers("/api/auth/register/start", "/api/auth/register/verify",
                                "/api/auth/register/resend").permitAll();
                        // 2FA ADMIN (09/11/2026): người gọi CHƯA có phiên — xác thực bằng token thử thách typ=mfa
                        // trong body (MfaChallengeTokens). Hạn mức: trần IP chung + 5 lần sai/15 phút (MfaService).
                        auth.requestMatchers(HttpMethod.POST, "/api/auth/mfa/email-code", "/api/auth/mfa/enroll/start",
                                "/api/auth/mfa/enroll/confirm", "/api/auth/mfa/verify").permitAll();
                        // Xác minh OTP thiết bị thứ 4+ trong 30 ngày (chống dùng chung tài khoản, V390):
                        auth.requestMatchers(HttpMethod.POST, "/api/auth/device/verify", "/api/auth/device/resend").permitAll();
                        // Phiên hỗ trợ chỉ-đọc (V370): tab mới đổi mã bàn giao lấy token support. Chưa có token;
                        // xác thực bằng mã (32 byte, 60 s, một lần) + cookie refresh_token HttpOnly của chính admin
                        // (Path=/api/auth nên endpoint phải nằm dưới /api/auth).
                        auth.requestMatchers(HttpMethod.POST, "/api/auth/support-session/redeem").permitAll();
                        auth.requestMatchers("/api/auth/logout").authenticated();
                        auth.requestMatchers("/api/auth/me", "/api/auth/me/**").authenticated();
                        auth.requestMatchers("/api/quiz/*/join").permitAll();  // guest join
                        // Value-first onboarding: guests preview their mentor before signup (read-only, non-sensitive)
                        auth.requestMatchers(HttpMethod.GET, "/api/onboarding/preview/**").permitAll();
                        // Value-first onboarding: khách chạy hết phễu TRƯỚC khi có tài khoản, nên
                        // hai đầu này phải mở. Có rate-limit theo IP trong GuestOnboardingController
                        // (bề mặt public mới ⇒ không để trần). Không đầu nào đọc/ghi dữ liệu của
                        // user đã tồn tại: sessionId là UUID ngẫu nhiên, và phiên đã claim thì
                        // PATCH bị từ chối.
                        auth.requestMatchers(HttpMethod.POST, "/api/onboarding/guest-session").permitAll();
                        auth.requestMatchers(HttpMethod.PATCH, "/api/onboarding/guest-session/*").permitAll();
                        // MoMo IPN webhook: called by MoMo servers (no JWT), secured via HMAC-SHA256 signature verification
                        auth.requestMatchers("/api/payments/momo/ipn").permitAll();
                        // Stripe webhook: called by Stripe servers (no JWT), secured via HMAC-SHA256 signature verification
                        auth.requestMatchers("/api/payments/stripe/webhook").permitAll();
                        // Apple App Store Server Notifications V2: called by Apple servers (no JWT), secured via JWS signature verification
                        auth.requestMatchers("/api/payments/apple/notifications").permitAll();
                        // SePay bank-transfer webhook: called by SePay servers (no JWT), secured via shared Apikey header (C3)
                        auth.requestMatchers("/api/payments/sepay/webhook").permitAll();

                        // Public media reads for the landing page are by TAG only (a known, non-enumerable
                        // tag). GET /api/v2/media/{id} is NOT public (T-6): it exposed metadata (s3Key, CDN
                        // url, uploader) for ANY sequential id to anonymous callers, so it now requires auth
                        // via anyRequest().authenticated().
                        auth.requestMatchers(HttpMethod.GET, "/api/v2/media/by-tag").permitAll();

                        // Public org-invitation preview + accept (token is the secret; PublicOrgInvitationController)
                        auth.requestMatchers("/api/public/**").permitAll();

                        // No STOMP/WebSocket config in this app yet — do not expose /ws until handshake auth exists.

                        // Keep health open; restrict info (build/git metadata) and prometheus + OpenAPI
                        auth.requestMatchers("/actuator/health").permitAll();
                        auth.requestMatchers("/actuator/info").hasRole("ADMIN");
                        // env/metrics expose config topology + operational data — ADMIN only.
                        // (Previously fell through to anyRequest().authenticated() → any logged-in STUDENT could read them.)
                        auth.requestMatchers("/actuator/env", "/actuator/env/**",
                                             "/actuator/metrics", "/actuator/metrics/**").hasRole("ADMIN");
                        if (isLocalProfile) {
                                auth.requestMatchers("/actuator/prometheus").permitAll();
                                auth.requestMatchers("/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").permitAll();
                        } else {
                                // ROLE_PROMETHEUS do PrometheusScrapeTokenFilter cấp khi scrape mang
                                // đúng bearer token tĩnh (PROMETHEUS_SCRAPE_TOKEN). Token rỗng → filter
                                // bất hoạt → thực tế chỉ còn ADMIN (fail-closed, đúng hành vi cũ).
                                auth.requestMatchers("/actuator/prometheus").hasAnyRole("ADMIN", "PROMETHEUS");
                                auth.requestMatchers("/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").hasRole("ADMIN");
                        }

                        // Audit M-10: URL-level backstop for the platform-admin surface. Every
                        // /api/admin/** controller already carries @PreAuthorize("hasRole('ADMIN')"),
                        // but this ensures a future admin controller that forgets the annotation is
                        // NOT silently reachable by any authenticated STUDENT — defense-in-depth so
                        // method-security is a second layer, not the sole one.
                        auth.requestMatchers("/api/admin/**").hasRole("ADMIN");

                        // Audit F-H1 (03/09/2026): cùng lý do như trên cho namespace admin của /v2.
                        // Trước đây prefix này KHÔNG có backstop URL, nên một endpoint quên annotation
                        // (review GET đang để isAuthenticated()) là mọi STUDENT gọi được. Toàn bộ
                        // controller dưới prefix này là quản trị nội dung → ADMIN-only.
                        auth.requestMatchers("/api/v2/admin/**").hasRole("ADMIN");

                        auth.anyRequest().authenticated();
                })
                .authenticationProvider(authenticationProvider())
                // Scrape-token filter đứng TRƯỚC jwt filter: set auth ROLE_PROMETHEUS xong thì
                // JwtAuthFilter thấy "already set" và bỏ qua (token tĩnh không phải JWT).
                .addFilterBefore(prometheusScrapeTokenFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(cookieCsrfOriginFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class)
                // Bảo trì đứng SAU jwt filter (đọc được role → admin bypass) và TRƯỚC
                // authorization: user thường nhận 503 MAINTENANCE thay vì lời từ chối quyền.
                // Phiên hỗ trợ chỉ-đọc: NGAY sau jwt filter (đăng ký trước maintenance — cùng mốc "after", Spring
                // giữ thứ tự thêm vào). Chặn method ghi + GET có tác dụng phụ, bật READ ONLY cho DB.
                .addFilterAfter(supportSessionReadOnlyFilter, JwtAuthFilter.class)
                .addFilterAfter(maintenanceModeFilter, JwtAuthFilter.class)
                .addFilterAfter(activeStudyLockFilter, JwtAuthFilter.class)
                .build();
    }

    @Bean
    public AuthenticationProvider authenticationProvider() {
        var provider = new DaoAuthenticationProvider();
        provider.setUserDetailsService(userDetailsService);
        provider.setPasswordEncoder(passwordEncoder());
        return provider;
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
        return config.getAuthenticationManager();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}
