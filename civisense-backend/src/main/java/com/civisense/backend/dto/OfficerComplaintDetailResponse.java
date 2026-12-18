package com.civisense.backend.dto;

import com.civisense.backend.entity.enums.ComplaintCategory;
import com.civisense.backend.entity.enums.ComplaintStatus;
import com.civisense.backend.entity.enums.PriorityLabel;

import java.time.Instant;
import java.util.List;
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
    ExplanationData explanation,
    // Citizen-supplied context
    String wardName,
    String landmark,
    Boolean immediateDanger,
    List<String> affectedGroups,
    String issueSince,
    String contactPhone,
    String photoData,
    ResourceDtos.WorkInfo work
) {
    public record ExplanationData(
        String topShapFeatures,
        String llmRationale,
        String recommendedAction,
        String policyCitations,
        String councilVotes
    ) {}
}
