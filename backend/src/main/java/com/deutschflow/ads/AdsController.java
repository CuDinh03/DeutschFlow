package com.deutschflow.ads;

import com.deutschflow.ads.AdRewardService.AdConfigResponse;
import com.deutschflow.ads.AdRewardService.AdSessionResponse;
import com.deutschflow.ads.AdRewardService.AdSessionStatusResponse;
import com.deutschflow.ads.AdRewardService.SsvOutcome;
import com.deutschflow.user.entity.User;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.Map;

/**
 * REST endpoints cho cơ chế quảng cáo tự nuôi app (Wave 3):
 * - {@code /api/ads/**}: authenticated (lấy config, cấp session nonce, kiểm trạng thái thưởng).
 * - {@code /api/public/ads/callbacks/admob-ssv}: public webhook được bảo vệ bằng chữ ký ECDSA Google AdMob.
 */
@RestController
@RequiredArgsConstructor
public class AdsController {

    public record CreateSessionRequest(String placement, String platform) {}

    private final AdRewardService adRewardService;

    @GetMapping("/api/ads/config")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<AdConfigResponse> getConfig(@AuthenticationPrincipal User currentUser) {
        return ResponseEntity.ok(adRewardService.getConfigForUser(currentUser.getId(), Instant.now()));
    }

    @PostMapping("/api/ads/reward/session")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> createSession(@AuthenticationPrincipal User currentUser,
                                           @RequestBody(required = false) CreateSessionRequest body) {
        try {
            String placement = body != null ? body.placement() : null;
            String platform = body != null ? body.platform() : null;
            AdSessionResponse res = adRewardService.issueSession(currentUser.getId(), placement, platform, Instant.now());
            return ResponseEntity.ok(res);
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/api/ads/reward/status/{sessionId}")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<?> getSessionStatus(@AuthenticationPrincipal User currentUser,
                                              @PathVariable String sessionId) {
        try {
            AdSessionStatusResponse status = adRewardService.getSessionStatus(currentUser.getId(), sessionId, Instant.now());
            return ResponseEntity.ok(status);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/api/public/ads/callbacks/admob-ssv")
    public ResponseEntity<String> admobSsvCallback(
            HttpServletRequest request,
            @RequestParam(value = "user_id", required = false) String userId,
            @RequestParam(value = "custom_data", required = false) String customData,
            @RequestParam(value = "transaction_id", required = false) String transactionId,
            @RequestParam(value = "key_id", required = false) String keyId,
            @RequestParam(value = "signature", required = false) String signature,
            @RequestParam(value = "ad_unit", required = false) String adUnit) {
        SsvOutcome outcome = adRewardService.handleAdMobSsv(
                request.getQueryString(), userId, customData, transactionId, keyId, signature, adUnit, Instant.now());
        return switch (outcome) {
            case GRANTED, DUPLICATE_IGNORED -> ResponseEntity.ok("OK");
            case INVALID_SIGNATURE -> ResponseEntity.status(HttpStatus.FORBIDDEN).body("Invalid signature");
            case REJECTED -> ResponseEntity.badRequest().body("Rejected");
        };
    }
}
