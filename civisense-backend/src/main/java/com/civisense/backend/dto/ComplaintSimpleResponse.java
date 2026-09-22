package com.civisense.backend.dto;

import com.civisense.backend.entity.enums.ComplaintCategory;
import com.civisense.backend.entity.enums.ComplaintStatus;
import java.time.Instant;
import java.util.UUID;

public record ComplaintSimpleResponse(
    UUID id,
    ComplaintCategory category,
    String description,
    String photoUrl,
    Double latitude,
    Double longitude,
    ComplaintStatus status,
    String wardName,
    Instant createdAt,
    Instant updatedAt
) {}
