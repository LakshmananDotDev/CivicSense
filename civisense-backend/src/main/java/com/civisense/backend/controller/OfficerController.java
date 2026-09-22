package com.civisense.backend.controller;

import com.civisense.backend.dto.OfficerActionRequest;
import com.civisense.backend.dto.OfficerComplaintDetailResponse;
import com.civisense.backend.dto.OfficerDashboardResponse;
import com.civisense.backend.entity.enums.ComplaintCategory;
import com.civisense.backend.entity.enums.ComplaintStatus;
import com.civisense.backend.security.CustomUserDetails;
import com.civisense.backend.service.OfficerService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/officer")
@PreAuthorize("hasAnyRole('OFFICER', 'ADMIN')")
@Tag(name = "Officer Interface", description = "Endpoints for civic officers to manage complaints")
@SecurityRequirement(name = "bearerAuth")
public class OfficerController {

    private final OfficerService officerService;

    public OfficerController(OfficerService officerService) {
        this.officerService = officerService;
    }

    @GetMapping("/dashboard")
    @Operation(summary = "Get officer's dashboard with assigned ward complaints")
    public List<OfficerDashboardResponse> getDashboard(
            @AuthenticationPrincipal CustomUserDetails userDetails,
            @RequestParam(required = false) ComplaintStatus status,
            @RequestParam(required = false) ComplaintCategory category) {
        return officerService.getDashboard(userDetails.getUser(), status, category);
    }

    @GetMapping("/complaints/{id}")
    @Operation(summary = "Get full complaint details including LLM explanation")
    public OfficerComplaintDetailResponse getComplaintDetail(
            @AuthenticationPrincipal CustomUserDetails userDetails,
            @PathVariable UUID id) {
        return officerService.getComplaintDetail(userDetails.getUser(), id);
    }

    @PostMapping("/complaints/{id}/action")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Accept or override an AI recommendation")
    public void recordAction(
            @AuthenticationPrincipal CustomUserDetails userDetails,
            @PathVariable UUID id,
            @Valid @RequestBody OfficerActionRequest request) {
        officerService.recordAction(userDetails.getUser(), id, request);
    }
}
