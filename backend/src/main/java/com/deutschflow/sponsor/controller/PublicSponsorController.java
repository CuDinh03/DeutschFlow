package com.deutschflow.sponsor.controller;

import com.deutschflow.sponsor.dto.SponsorPlacementDto;
import com.deutschflow.sponsor.service.SponsorService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.time.Instant;

/**
 * Endpoint công khai phục vụ thẻ tài trợ ngữ cảnh ({@code /api/public/sponsors/**}).
 * Đi qua {@code PublicApiRateLimitFilter}; không thu thập PII.
 */
@RestController
@RequestMapping("/api/public/sponsors")
@RequiredArgsConstructor
public class PublicSponsorController {

    public record SponsorEventRequest(long placementId, String eventType, String surface, String occupationCode) {}

    private final SponsorService sponsorService;

    @GetMapping("/active")
    public ResponseEntity<SponsorPlacementDto> getActive(
            @RequestParam("surface") String surface,
            @RequestParam(value = "occupation", required = false) String occupation) {
        return sponsorService.findActiveFor(surface, occupation, Instant.now())
                .map(dto -> ResponseEntity.ok()
                        .cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic())
                        .body(dto))
                .orElseGet(() -> ResponseEntity.noContent()
                        .cacheControl(CacheControl.maxAge(Duration.ofMinutes(2)).cachePublic())
                        .build());
    }

    @PostMapping("/events")
    public ResponseEntity<Void> trackEvent(@RequestBody SponsorEventRequest body) {
        if (body == null) return ResponseEntity.badRequest().build();
        sponsorService.recordEvent(body.placementId(), body.eventType(), body.surface(), body.occupationCode());
        return ResponseEntity.noContent().build();
    }
}
