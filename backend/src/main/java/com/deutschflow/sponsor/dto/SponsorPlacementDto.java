package com.deutschflow.sponsor.dto;

public record SponsorPlacementDto(
        long id,
        String slug,
        String sponsorName,
        String badgeLabel,
        String headline,
        String body,
        String ctaLabel,
        String targetUrl,
        boolean houseAd
) {}
