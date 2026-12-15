package com.deutschflow.sponsor.service;

import com.deutschflow.sponsor.dto.SponsorPlacementDto;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

/**
 * Phục vụ thẻ tài trợ ngữ cảnh ({@code Direct Sponsor}) cho Web công khai & Mobile OTA.
 * Không lưu định danh cá nhân (không cần IDFA/ATT); chỉ khớp theo {@code surface} và
 * {@code occupationCode} để giữ trải nghiệm sạch và đúng tệp người học tiếng Đức.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SponsorService {

    private static final Set<String> ALLOWED_SURFACES = Set.of(
            "WEB_CAM_NANG", "WEB_HOC_NGHE", "WEB_PHONG_VAN", "MOBILE_HOME"
    );
    private static final Set<String> ALLOWED_EVENTS = Set.of("IMPRESSION", "CLICK");

    private final JdbcTemplate jdbcTemplate;

    public Optional<SponsorPlacementDto> findActiveFor(String rawSurface, String rawOccupation, Instant now) {
        String surface = normalizeSurface(rawSurface);
        if (surface == null) return Optional.empty();
        String occupation = normalizeCode(rawOccupation);
        Timestamp nowTs = Timestamp.from(now);

        List<Row> rows = jdbcTemplate.query("""
                        SELECT id, slug, sponsor_name, badge_label, headline, body, cta_label, target_url,
                               surfaces, occupation_tags, is_house_ad
                        FROM sponsor_placements
                        WHERE is_active = TRUE
                          AND (starts_at IS NULL OR starts_at <= ?)
                          AND (ends_at IS NULL OR ends_at > ?)
                        ORDER BY is_house_ad ASC, priority ASC, id ASC
                        LIMIT 30
                        """,
                (rs, i) -> new Row(
                        rs.getLong("id"),
                        rs.getString("slug"),
                        rs.getString("sponsor_name"),
                        rs.getString("badge_label"),
                        rs.getString("headline"),
                        rs.getString("body"),
                        rs.getString("cta_label"),
                        rs.getString("target_url"),
                        rs.getString("surfaces"),
                        rs.getString("occupation_tags"),
                        rs.getBoolean("is_house_ad")
                ),
                nowTs, nowTs);

        Row fallback = null;
        for (Row r : rows) {
            if (!isSafeTargetUrl(r.targetUrl())) continue;
            if (!containsToken(r.surfaces(), surface, true)) continue;
            boolean hasOccupationFilter = r.occupationTags() != null && !r.occupationTags().isBlank();
            if (hasOccupationFilter) {
                if (occupation != null && containsToken(r.occupationTags(), occupation, false)) {
                    return Optional.of(toDto(r));
                }
            } else if (fallback == null) {
                fallback = r;
            }
        }
        return Optional.ofNullable(fallback).map(SponsorService::toDto);
    }

    public boolean recordEvent(long placementId, String rawEventType, String rawSurface, String rawOccupation) {
        String eventType = rawEventType == null ? null : rawEventType.trim().toUpperCase(Locale.ROOT);
        String surface = normalizeSurface(rawSurface);
        if (placementId <= 0 || eventType == null || !ALLOWED_EVENTS.contains(eventType) || surface == null) {
            return false;
        }
        String occupation = normalizeCode(rawOccupation);
        try {
            int updated = jdbcTemplate.update("""
                            INSERT INTO sponsor_events (placement_id, event_type, surface, occupation_code)
                            SELECT id, ?, ?, ?
                            FROM sponsor_placements
                            WHERE id = ? AND is_active = TRUE
                            """,
                    eventType, surface, occupation, placementId);
            return updated > 0;
        } catch (Exception e) {
            log.debug("[Sponsor] Không ghi được sự kiện {} cho placement {}: {}", eventType, placementId, e.getMessage());
            return false;
        }
    }

    static boolean isSafeTargetUrl(String url) {
        if (url == null) return false;
        String u = url.trim();
        return u.startsWith("https://") || (u.startsWith("/") && !u.startsWith("//"));
    }

    private static String normalizeSurface(String raw) {
        if (raw == null) return null;
        String s = raw.trim().toUpperCase(Locale.ROOT);
        return ALLOWED_SURFACES.contains(s) ? s : null;
    }

    private static String normalizeCode(String raw) {
        if (raw == null) return null;
        String c = raw.trim().toLowerCase(Locale.ROOT);
        if (c.isEmpty() || c.length() > 64) return null;
        return c;
    }

    private static boolean containsToken(String csv, String expected, boolean upper) {
        if (csv == null || csv.isBlank()) return false;
        return Arrays.stream(csv.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .map(s -> upper ? s.toUpperCase(Locale.ROOT) : s.toLowerCase(Locale.ROOT))
                .anyMatch(expected::equals);
    }

    private static SponsorPlacementDto toDto(Row r) {
        return new SponsorPlacementDto(
                r.id(),
                r.slug(),
                r.sponsorName(),
                r.badgeLabel(),
                r.headline(),
                r.body(),
                r.ctaLabel(),
                r.targetUrl(),
                r.houseAd()
        );
    }

    private record Row(
            long id,
            String slug,
            String sponsorName,
            String badgeLabel,
            String headline,
            String body,
            String ctaLabel,
            String targetUrl,
            String surfaces,
            String occupationTags,
            boolean houseAd
    ) {}
}
