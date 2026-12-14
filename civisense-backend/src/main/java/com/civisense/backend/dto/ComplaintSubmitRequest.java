package com.civisense.backend.dto;

import com.civisense.backend.entity.enums.ComplaintCategory;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

public record ComplaintSubmitRequest(
    @NotNull(message = "Category is required")
    ComplaintCategory category,

    @NotBlank(message = "Description is required")
    @Size(min = 10, max = 2000, message = "Description must be 10-2000 characters")
    String description,

    @DecimalMin("-90") @DecimalMax("90")
    Double latitude,
    @DecimalMin("-180") @DecimalMax("180")
    Double longitude,

    @NotNull(message = "Ward ID is required")
    UUID wardId,

    @Size(max = 255, message = "Landmark must be under 255 characters")
    String landmark,

    Boolean immediateDanger,

    @Size(max = 7)
    List<@Pattern(regexp = "CHILDREN_SCHOOL|ELDERLY_DISABLED|HOSPITAL_AMBULANCE|PEDESTRIANS|TRAFFIC|HOMES|BUSINESSES",
                  message = "Unknown affected group") String> affectedGroups,

    @Pattern(regexp = "TODAY|FEW_DAYS|WEEK|MONTH|LONGER", message = "Unknown duration")
    String issueSince,

    @Pattern(regexp = "^$|^[+0-9 ()-]{7,20}$", message = "Enter a valid phone number")
    String contactPhone,

    // ~400 KB JPEG as base64 is ~550 KB of text
    @Size(max = 700_000, message = "Photo is too large")
    @Pattern(regexp = "^$|^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$", message = "Photo must be a JPEG, PNG or WebP image")
    String photoData
) {}
