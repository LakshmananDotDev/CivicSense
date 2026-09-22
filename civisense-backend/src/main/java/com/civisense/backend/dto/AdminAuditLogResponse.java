package com.civisense.backend.dto;

import com.civisense.backend.entity.enums.ActionType;
import java.time.Instant;
import java.util.UUID;

public record AdminAuditLogResponse(
    UUID actionId,
    UUID officerId,
    String officerEmail,
    UUID complaintId,
    ActionType actionType,
    String overrideReason,
    Instant timestamp
) {}
