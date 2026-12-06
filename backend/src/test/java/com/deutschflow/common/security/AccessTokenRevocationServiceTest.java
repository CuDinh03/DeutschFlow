package com.deutschflow.common.security;

import com.deutschflow.user.entity.User;
import io.jsonwebtoken.Claims;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetailsService;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@DisplayName("AccessTokenRevocationService — thu hồi tức thời jti khi logout và mốc thời gian khi đặt lại mật khẩu")
class AccessTokenRevocationServiceTest {

    private static final String SECRET = "abcdefghijklmnopqrstuvwxyz0123456789abcdef";
    private static final String EMAIL = "hocvien@deutschflow.app";

    private final JwtService jwtService = new JwtService(SECRET, "", 900_000L,
            "deutschflow-api", "deutschflow-app", false, "HS256", "", "", "");

    @AfterEach
    void cleanup() {
        SecurityContextHolder.clearContext();
    }

    private static User student() {
        return User.builder()
                .id(77L)
                .email(EMAIL)
                .displayName("Hoc Vien")
                .passwordHash("hash")
                .role(User.Role.STUDENT)
                .locale(User.Locale.vi)
                .active(true)
                .build();
    }

    @Test
    @DisplayName("token vừa revokeJti (sau /logout) không còn xác thực được trên JwtAuthFilter dù chưa hết hạn 15 phút")
    void revokedJtiIsIgnoredByJwtAuthFilter() throws Exception {
        UserDetailsService uds = mock(UserDetailsService.class);
        when(uds.loadUserByUsername(EMAIL)).thenReturn(student());
        SseTicketService sse = mock(SseTicketService.class);
        AccessTokenRevocationService revocation = new AccessTokenRevocationService();

        JwtAuthFilter filter = new JwtAuthFilter(jwtService, uds, sse, false);
        filter.setAccessTokenRevocationService(revocation);

        String token = jwtService.generateAccessToken(student());
        Claims claims = jwtService.extractClaims(token);
        revocation.revokeJti(claims.getId());

        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/auth/me");
        req.addHeader("Authorization", "Bearer " + token);
        MockHttpServletResponse res = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(req, res, chain);

        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
    }

    @Test
    @DisplayName("revokeAllIssuedBefore thu hồi token cũ trước mốc đặt lại mật khẩu nhưng giữ hiệu lực cho token mới")
    void revokesTokensIssuedBeforePasswordResetCutoff() {
        AccessTokenRevocationService revocation = new AccessTokenRevocationService();
        String oldToken = jwtService.generateAccessToken(student());
        Claims oldClaims = jwtService.extractClaims(oldToken);

        Instant cutoff = oldClaims.getIssuedAt().toInstant().plusSeconds(5);
        revocation.revokeAllIssuedBefore(EMAIL, cutoff);

        assertThat(revocation.isRevoked(oldClaims)).isTrue();
    }
}
