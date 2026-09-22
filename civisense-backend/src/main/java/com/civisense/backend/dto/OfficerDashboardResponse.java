package com.civisense.backend.dto;

import com.civisense.backend.entity.enums.ComplaintCategory;
import com.civisense.backend.entity.enums.ComplaintStatus;
import com.civisense.backend.entity.enums.PriorityLabel;

import java.time.Instant;
import java.util.UUID;

public record OfficerDashboardResponse(
    UUID id,
    ComplaintCategory category,
    ComplaintStatus status,
    Double impactScore,
    PriorityLabel priorityLabel,
    String shortDescription,
    Instant createdAt
) {}
