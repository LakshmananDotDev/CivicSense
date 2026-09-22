package com.civisense.backend.dto;

import java.util.UUID;

public record OfficerResponse(
    UUID id,
    String email,
    String role,
    UUID wardId,
    String wardName
) {}
