package com.civisense.backend.dto;

import java.util.UUID;

public record WardResponse(
    UUID id,
    String name,
    Double populationDensity,
    Double vulnerabilityScore,
    Integer schoolCount,
    Integer hospitalCount
) {}
