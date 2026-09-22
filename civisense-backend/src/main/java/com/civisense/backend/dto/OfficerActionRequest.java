package com.civisense.backend.dto;

import com.civisense.backend.entity.enums.ActionType;
import jakarta.validation.constraints.NotNull;

public record OfficerActionRequest(
    @NotNull(message = "Action type is required")
    ActionType action,
    
    String overrideReason
) {}
