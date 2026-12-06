package com.deutschflow.common.security;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.assertj.core.api.Assertions.assertThat;

@DisplayName("CookieCsrfOriginFilter — chống CSRF khi xác thực bằng cookie HttpOnly")
class CookieCsrfOriginFilterTest {

    private final CookieCsrfOriginFilter filter =
            new CookieCsrfOriginFilter("https://mydeutschflow.com,http://localhost:3000");

    @Test
    @DisplayName("chặn POST mang cookie auth_access từ Origin lạ (403 CSRF_ORIGIN_MISMATCH)")
    void blocksUntrustedOriginWithAuthCookie() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/user/profile");
        req.setCookies(new Cookie("auth_access", "jwt-value"));
        req.addHeader("Origin", "https://attacker.example");
        MockHttpServletResponse res = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(req, res, chain);

        assertThat(res.getStatus()).isEqualTo(HttpServletResponse.SC_FORBIDDEN);
        assertThat(res.getContentAsString()).contains("CSRF_ORIGIN_MISMATCH");
        assertThat(chain.getRequest()).isNull();
    }

    @Test
    @DisplayName("chặn POST mang cookie refresh_token khi Sec-Fetch-Site=cross-site")
    void blocksCrossSiteFetchMetadata() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/auth/refresh");
        req.setCookies(new Cookie("refresh_token", "rt-value"));
        req.addHeader("Sec-Fetch-Site", "cross-site");
        MockHttpServletResponse res = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(req, res, chain);

        assertThat(res.getStatus()).isEqualTo(HttpServletResponse.SC_FORBIDDEN);
        assertThat(chain.getRequest()).isNull();
    }

    @Test
    @DisplayName("cho phép POST mang cookie auth_access từ Origin hợp lệ https://mydeutschflow.com")
    void allowsTrustedOriginWithAuthCookie() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/user/profile");
        req.setCookies(new Cookie("auth_access", "jwt-value"));
        req.addHeader("Origin", "https://mydeutschflow.com");
        req.addHeader("Sec-Fetch-Site", "same-site");
        MockHttpServletResponse res = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(req, res, chain);

        assertThat(res.getStatus()).isEqualTo(HttpServletResponse.SC_OK);
        assertThat(chain.getRequest()).isNotNull();
    }

    @Test
    @DisplayName("miễn trừ POST mang Authorization: Bearer tường minh (Mobile Expo / SupportSession)")
    void exemptsExplicitBearerHeader() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/support-session/end");
        req.setCookies(new Cookie("auth_access", "admin-cookie"));
        req.addHeader("Authorization", "Bearer support-token");
        req.addHeader("Origin", "https://unlisted-mobile-webview.local");
        MockHttpServletResponse res = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        filter.doFilter(req, res, chain);

        assertThat(res.getStatus()).isEqualTo(HttpServletResponse.SC_OK);
        assertThat(chain.getRequest()).isNotNull();
    }
}
