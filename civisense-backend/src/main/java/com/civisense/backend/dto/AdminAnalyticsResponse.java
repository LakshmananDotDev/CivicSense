package com.civisense.backend.dto;

import java.util.Map;
import java.util.UUID;

public record AdminAnalyticsResponse(
    long totalComplaints,
    Map<UUID, Long> complaintsPerWard,
    Map<UUID, String> wardNames,
    double averageResolutionTimeDays,
    double overrideRatePercentage
) {}
