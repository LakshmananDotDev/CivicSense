package com.civisense.backend.controller;

import com.civisense.backend.dto.ComplaintSimpleResponse;
import com.civisense.backend.dto.ComplaintSubmitRequest;
import com.civisense.backend.security.CustomUserDetails;
import com.civisense.backend.service.ComplaintService;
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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/complaints")
@Tag(name = "Citizen Complaints", description = "Endpoints for citizens to submit and view complaints")
@SecurityRequirement(name = "bearerAuth")
public class CitizenController {

    private final ComplaintService complaintService;

    public CitizenController(ComplaintService complaintService) {
        this.complaintService = complaintService;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('CITIZEN', 'ADMIN')")
    @Operation(summary = "Submit a new complaint")
    public ComplaintSimpleResponse submitComplaint(
            @AuthenticationPrincipal CustomUserDetails userDetails,
            @Valid @RequestBody ComplaintSubmitRequest request) {
        return complaintService.submitComplaint(userDetails.getUser(), request);
    }

    @GetMapping("/mine")
    @PreAuthorize("hasAnyRole('CITIZEN', 'ADMIN')")
    @Operation(summary = "Get current citizen's complaints")
    public List<ComplaintSimpleResponse> getMyComplaints(
            @AuthenticationPrincipal CustomUserDetails userDetails) {
        return complaintService.getCitizenComplaints(userDetails.getUser());
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get simplified public view of a complaint")
    public ComplaintSimpleResponse getComplaint(@PathVariable UUID id) {
        // Anyone can view a simple complaint by ID in a public city portal
        return complaintService.getComplaint(id);
    }
}
