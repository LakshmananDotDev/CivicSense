package com.civisense.backend.dto;

import com.civisense.backend.entity.enums.ComplaintCategory;
import com.civisense.backend.entity.enums.ComplaintStatus;
import com.civisense.backend.entity.enums.PriorityLabel;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record OfficerDashboardResponse(
    UUID id,
    ComplaintCategory category,
    ComplaintStatus status,
    Double impactScore,
    PriorityLabel priorityLabel,
    String shortDescription,
    Instant createdAt,
    // --- Ranking (see OfficerService#rankComparator) ---
    Integer rank,              // 1 = act on first; null once scheduled or resolved
    Instant dueAt,             // response target from the priority's SLA
    boolean overdue,
    long waitingHours,
    List<String> rankReasons,  // plain-language reasons, most important first
    String wardName,
    Double latitude,
    Double longitude
) {}
