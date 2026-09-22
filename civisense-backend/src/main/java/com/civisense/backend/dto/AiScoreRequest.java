package com.civisense.backend.dto;

import java.util.List;

public record AiScoreRequest(
    String category,
    String description,
    String ward_name,
    Double ward_population_density,
    Double ward_vulnerability_score,
    Integer ward_school_count,
    Integer ward_hospital_count,
    Integer repeat_count,
    Integer days_since_reported
) {}
