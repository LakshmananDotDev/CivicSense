package com.civisense.backend.dto;

import com.civisense.backend.entity.enums.ComplaintCategory;
import com.civisense.backend.entity.enums.ComplaintStatus;
import com.civisense.backend.entity.enums.PriorityLabel;

import java.time.Instant;
import java.util.UUID;

public record OfficerComplaintDetailResponse(
    UUID id,
    ComplaintCategory category,
    String description,
    String photoUrl,
    Double latitude,
    Double longitude,
    ComplaintStatus status,
    Double impactScore,
    PriorityLabel priorityLabel,
    Instant createdAt,
    ExplanationData explanation
) {
    public record ExplanationData(
        String topShapFeatures,
        String llmRationale,
        String recommendedAction,
        String policyCitations
    ) {}
}
