package com.deutschflow.user.service;

import com.deutschflow.common.exception.BadRequestException;
import com.deutschflow.common.mail.TransactionalMail;
import com.deutschflow.common.security.AccessTokenRevocationService;
import com.deutschflow.common.security.ActiveStudyLockFilter;
import com.deutschflow.common.security.ActiveStudyLockService;
import com.deutschflow.common.security.AuthTokenAttributes;
import com.deutschflow.common.security.JwtService;
import com.deutschflow.user.dto.LoginRequest;
import com.deutschflow.user.dto.LoginResult;
import com.deutschflow.user.entity.RefreshToken;
import com.deutschflow.user.entity.User;
import com.deutschflow.user.entity.UserTrustedDevice;
import com.deutschflow.user.repository.RefreshTokenRepository;
import com.deutschflow.user.repository.UserRepository;
import com.deutschflow.user.repository.UserTrustedDeviceRepository;
import io.jsonwebtoken.Claims;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@DisplayName("Chống dùng chung tài khoản — 1 Web + 1 Mobile, trần 3 thiết bị/30 ngày & khoá 1 thiết bị làm bài")
class AccountSharingGuardTest {

    private static final String SECRET = "abcdefghijklmnopqrstuvwxyz0123456789abcdef";

    private final JwtService jwtService = new JwtService(SECRET, "", 900_000L,
            "deutschflow-api", "deutschflow-app", false, "HS256", "", "", "");

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    private static User student() {
        return User.builder()
                .id(88L)
                .email("hocvien@deutschflow.app")
                .displayName("Học Viên")
                .passwordHash("hash")
                .role(User.Role.STUDENT)
                .locale(User.Locale.vi)
                .active(true)
                .build();
    }

    @Test
    @DisplayName("1) Đăng nhập trên iPhone (MOBILE) chỉ thay thế khe MOBILE, giữ nguyên khe WEB và cắt ngay jti cũ; thiết bị bị thay thế gọi refresh nhận SESSION_SUPERSEDED mà không đá ngược máy mới")
    void loginOnMobileSupersedesOnlyMobileSlotAndDoesNotKickWebOrTriggerFalseTheft() {
        UserRepository userRepo = mock(UserRepository.class);
        RefreshTokenRepository rtRepo = mock(RefreshTokenRepository.class);
        UserAvatarService avatarSvc = mock(UserAvatarService.class);
        AuthenticationManager authMgr = mock(AuthenticationManager.class);
        AccessTokenRevocationService revocationSvc = new AccessTokenRevocationService();

        AuthService authService = new AuthService(
                userRepo, rtRepo, avatarSvc, mock(JdbcTemplate.class), mock(PasswordEncoder.class),
                jwtService, authMgr, mock(StudentTrialSubscriptionProvisioner.class),
                null, null, null, null, null, null, null);
        ReflectionTestUtils.setField(authService, "refreshTokenExpiryMs", 604_800_000L);
        ReflectionTestUtils.setField(authService, "accessTokenRevocationService", revocationSvc);

        User user = student();
        when(userRepo.findByEmailIgnoreCase(user.getEmail())).thenReturn(Optional.of(user));

        String oldMobileToken = jwtService.generateAccessToken(user, null, null, null, "mob_old", "MOBILE", "jti-mobile-old");
        RefreshToken existingMobile = RefreshToken.builder()
                .id(10L).user(user).token("rt-mob-old").slot(RefreshToken.SLOT_MOBILE)
                .deviceId("mob_old").lastAccessJti("jti-mobile-old")
                .expiresAt(LocalDateTime.now().plusDays(7)).revoked(false).build();
        when(rtRepo.findActiveByUserIdAndSlot(88L, RefreshToken.SLOT_MOBILE)).thenReturn(List.of(existingMobile));
        when(rtRepo.save(any(RefreshToken.class))).thenAnswer(inv -> inv.getArgument(0));

        SessionContext newIphoneCtx = new SessionContext(
                RefreshToken.SLOT_MOBILE, "mob_iphone15", "iOS App", "1.2.3.4", true, false);
        LoginResult res = authService.login(new LoginRequest(user.getEmail(), "pw"), newIphoneCtx);

        assertThat(res).isInstanceOf(LoginResult.Session.class);
        // Chỉ thu hồi khe MOBILE, TUYỆT ĐỐI không gọi revokeAllByUserId (để phiên WEB trên Laptop sống nguyên)
        verify(rtRepo).revokeActiveByUserIdAndSlot(88L, RefreshToken.SLOT_MOBILE, RefreshToken.REASON_SUPERSEDED);
        verify(rtRepo, never()).revokeAllByUserId(anyLong());
        // Access token của iPhone cũ bị cắt tức thời trong 0 giây qua jti
        assertThat(revocationSvc.isRevoked(jwtService.extractClaims(oldMobileToken))).isTrue();

        // Khi iPhone cũ trễ hạn cố gọi /auth/refresh bằng token đã SUPERSEDED: chỉ báo SESSION_SUPERSEDED, không đá ngược máy mới!
        existingMobile.setRevoked(true);
        existingMobile.setRevokeReason(RefreshToken.REASON_SUPERSEDED);
        when(rtRepo.findByToken("rt-mob-old")).thenReturn(Optional.of(existingMobile));

        BadRequestException ex = assertThrows(BadRequestException.class, () -> authService.refresh("rt-mob-old"));
        assertThat(ex.getCode()).isEqualTo("SESSION_SUPERSEDED");
        verify(rtRepo, never()).revokeAllByUserId(anyLong());
    }

    @Test
    @DisplayName("2) Trần 3 thiết bị tin cậy / 30 ngày: 3 thiết bị đầu vào thẳng, thiết bị thứ 4 bắt buộc nhập mã OTP 6 số gửi qua email và thay thế thiết bị cũ nhất")
    void fourthDistinctDeviceIn30DaysRequiresEmailOtpAndEvictsOldestTrustedDevice() {
        UserTrustedDeviceRepository devRepo = mock(UserTrustedDeviceRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        TransactionalMail mail = mock(TransactionalMail.class);
        TrustedDeviceService svc = new TrustedDeviceService(devRepo, userRepo, jwtService, mail, true, 3, 30);

        User user = student();
        when(userRepo.findById(88L)).thenReturn(Optional.of(user));

        List<UserTrustedDevice> stored = new ArrayList<>();
        LocalDateTime now = LocalDateTime.now();
        stored.add(UserTrustedDevice.builder().id(1L).userId(88L).deviceId("web_dev1").slot("WEB").firstTrustedAt(now.minusDays(10)).lastSeenAt(now.minusDays(10)).build());
        stored.add(UserTrustedDevice.builder().id(2L).userId(88L).deviceId("mob_dev2").slot("MOBILE").firstTrustedAt(now.minusDays(5)).lastSeenAt(now.minusDays(5)).build());
        stored.add(UserTrustedDevice.builder().id(3L).userId(88L).deviceId("web_dev3").slot("WEB").firstTrustedAt(now.minusDays(1)).lastSeenAt(now.minusDays(1)).build());

        when(devRepo.findByUserIdAndDeviceId(eq(88L), anyString())).thenAnswer(inv -> {
            String did = inv.getArgument(1);
            return stored.stream().filter(d -> d.getDeviceId().equals(did)).findFirst();
        });
        when(devRepo.findActiveInWindowOrderByOldest(eq(88L), any())).thenReturn(stored);

        // Thiết bị đã tin cậy (mob_dev2) đăng nhập lại → vào thẳng, không gửi OTP
        var knownDecision = svc.evaluateOrChallenge(user,
                new SessionContext("MOBILE", "mob_dev2", "iOS App", "1.1.1.1", true, false));
        assertThat(knownDecision).isInstanceOf(TrustedDeviceService.Decision.Allowed.class);
        verify(mail, never()).sendRich(anyString(), anyString(), anyString(), anyString(), anyString());

        // Thiết bị lạ thứ 4 (web_dev4) → chặn lại, gửi email OTP và trả ChallengeRequired
        var fourthDecision = svc.evaluateOrChallenge(user,
                new SessionContext("WEB", "web_dev4", "Chrome · Windows", "2.2.2.2", true, true));
        assertThat(fourthDecision).isInstanceOf(TrustedDeviceService.Decision.ChallengeRequired.class);
        verify(mail).sendRich(eq("device-verification"), eq(user.getEmail()), anyString(), anyString(), anyString());

        String challengeToken = ((TrustedDeviceService.Decision.ChallengeRequired) fourthDecision).challenge().challengeToken();
        svc.seedOtpForTest(88L, "web_dev4", "654321");

        // Nhập sai mã → từ chối DEVICE_OTP_INVALID
        BadRequestException badOtp = assertThrows(BadRequestException.class,
                () -> svc.verifyOtpAndTrustDevice(challengeToken, "000000", "Chrome · Windows", "2.2.2.2"));
        assertThat(badOtp.getCode()).isEqualTo(TrustedDeviceService.CODE_DEVICE_OTP_INVALID);

        // Nhập đúng mã 654321 → xoá thiết bị cũ nhất (web_dev1) và ghi nhận web_dev4
        var verified = svc.verifyOtpAndTrustDevice(challengeToken, "654321", "Chrome · Windows", "2.2.2.2");
        assertThat(verified.deviceId()).isEqualTo("web_dev4");
        verify(devRepo).delete(stored.get(0));
        var savedCaptor = org.mockito.ArgumentCaptor.forClass(UserTrustedDevice.class);
        verify(devRepo, org.mockito.Mockito.times(2)).save(savedCaptor.capture());
        assertThat(savedCaptor.getAllValues().get(1).getDeviceId()).isEqualTo("web_dev4");
    }

    @Test
    @DisplayName("3) ActiveStudyLockFilter: cho phép 1 Web + 1 Mobile cùng đọc thông báo/dashboard, nhưng chặn 409 CONCURRENT_STUDY_ACTIVE khi máy thứ 2 vào làm đề/gọi AI cùng lúc, và mở ngay khi máy 1 nộp bài")
    void activeStudyLockBlocksSecondDeviceOnExamOrAiUntilFirstDeviceFinishes() throws Exception {
        ActiveStudyLockService lockSvc = new ActiveStudyLockService(true, 45);
        ActiveStudyLockFilter filter = new ActiveStudyLockFilter(lockSvc);
        User user = student();

        String laptopJwt = jwtService.generateAccessToken(user, null, null, null, "web_laptop", "WEB", "j1");
        String iphoneJwt = jwtService.generateAccessToken(user, null, null, null, "mob_iphone", "MOBILE", "j2");
        Claims laptopClaims = jwtService.extractClaims(laptopJwt);
        Claims iphoneClaims = jwtService.extractClaims(iphoneJwt);

        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities()));

        // Laptop bắt đầu vào phòng thi → 200 OK (giữ khoá)
        MockHttpServletRequest r1 = new MockHttpServletRequest("GET", "/api/mock-exams/12/questions");
        r1.setAttribute(AuthTokenAttributes.CLAIMS, laptopClaims);
        MockHttpServletResponse res1 = new MockHttpServletResponse();
        filter.doFilter(r1, res1, new MockFilterChain());
        assertThat(res1.getStatus()).isEqualTo(HttpServletResponse.SC_OK);

        // Cùng lúc đó iPhone chỉ xem Dashboard thụ động → vẫn 200 OK (không bị khoá phiền)
        MockHttpServletRequest rPassive = new MockHttpServletRequest("GET", "/api/student/dashboard");
        rPassive.setAttribute(AuthTokenAttributes.CLAIMS, iphoneClaims);
        MockHttpServletResponse resPassive = new MockHttpServletResponse();
        filter.doFilter(rPassive, resPassive, new MockFilterChain());
        assertThat(resPassive.getStatus()).isEqualTo(HttpServletResponse.SC_OK);

        // Nhưng iPhone cố mở phòng luyện nói AI / làm bài cùng lúc → bị chặn 409 CONCURRENT_STUDY_ACTIVE!
        MockHttpServletRequest rConflict = new MockHttpServletRequest("POST", "/api/ai-speaking/sessions");
        rConflict.setAttribute(AuthTokenAttributes.CLAIMS, iphoneClaims);
        MockHttpServletResponse resConflict = new MockHttpServletResponse();
        filter.doFilter(rConflict, resConflict, new MockFilterChain());
        assertThat(resConflict.getStatus()).isEqualTo(HttpServletResponse.SC_CONFLICT);
        assertThat(resConflict.getContentAsString()).contains("CONCURRENT_STUDY_ACTIVE");

        // Laptop nộp bài thi (/finish) → khoá tự nhả trong 0 giây → iPhone vào học tiếp được ngay!
        MockHttpServletRequest rFinish = new MockHttpServletRequest("POST", "/api/mock-exams/attempts/99/finish");
        rFinish.setAttribute(AuthTokenAttributes.CLAIMS, laptopClaims);
        MockHttpServletResponse resFinish = new MockHttpServletResponse();
        filter.doFilter(rFinish, resFinish, new MockFilterChain());
        assertThat(resFinish.getStatus()).isEqualTo(HttpServletResponse.SC_OK);

        MockHttpServletRequest rIphoneAfter = new MockHttpServletRequest("POST", "/api/ai-speaking/sessions");
        rIphoneAfter.setAttribute(AuthTokenAttributes.CLAIMS, iphoneClaims);
        MockHttpServletResponse resIphoneAfter = new MockHttpServletResponse();
        filter.doFilter(rIphoneAfter, resIphoneAfter, new MockFilterChain());
        assertThat(resIphoneAfter.getStatus()).isEqualTo(HttpServletResponse.SC_OK);
    }
}
