package com.civisense.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

public record WardRequest(
    @NotBlank(message = "Name is required")
    String name,
    
    @NotNull(message = "Population density is required")
    Double populationDensity,
    
    @NotNull(message = "Vulnerability score is required")
    Double vulnerabilityScore,
    
    @NotNull(message = "School count is required")
    Integer schoolCount,
    
    @NotNull(message = "Hospital count is required")
    Integer hospitalCount
) {}
