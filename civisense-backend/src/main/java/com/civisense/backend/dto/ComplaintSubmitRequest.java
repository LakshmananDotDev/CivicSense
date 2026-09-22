package com.civisense.backend.dto;

import com.civisense.backend.entity.enums.ComplaintCategory;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

public record ComplaintSubmitRequest(
    @NotNull(message = "Category is required")
    ComplaintCategory category,
    
    @NotBlank(message = "Description is required")
    String description,
    
    Double latitude,
    Double longitude,
    
    @NotNull(message = "Ward ID is required")
    UUID wardId
) {}
