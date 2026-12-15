package com.deutschflow.sponsor.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class SponsorServiceTest {

    @Test
    @DisplayName("isSafeTargetUrl chỉ cho phép https:// hoặc đường dẫn tương đối an toàn, chặn javascript:/http:")
    void isSafeTargetUrl_blocksUnsafeSchemes() {
        assertThat(SponsorService.isSafeTargetUrl("https://partner.example.de/ausbildung")).isTrue();
        assertThat(SponsorService.isSafeTargetUrl("/chi-phi/")).isTrue();
        assertThat(SponsorService.isSafeTargetUrl("http://insecure.example.com")).isFalse();
        assertThat(SponsorService.isSafeTargetUrl("javascript:alert(1)")).isFalse();
        assertThat(SponsorService.isSafeTargetUrl("//evil.example.com")).isFalse();
        assertThat(SponsorService.isSafeTargetUrl(null)).isFalse();
    }
}
