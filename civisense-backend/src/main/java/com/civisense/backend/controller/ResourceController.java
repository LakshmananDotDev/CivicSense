package com.civisense.backend.controller;

import com.civisense.backend.dto.ResourceDtos.*;
import com.civisense.backend.security.CustomUserDetails;
import com.civisense.backend.service.ResourceService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@SecurityRequirement(name = "bearerAuth")
@Tag(name = "Resources", description = "Field crews, work scheduling and ward budgets")
public class ResourceController {

    private final ResourceService resourceService;

    public ResourceController(ResourceService resourceService) {
        this.resourceService = resourceService;
    }

    // ---- officers (and admins, across all wards) ----

    @GetMapping("/api/officer/resources")
    @PreAuthorize("hasAnyRole('OFFICER', 'ADMIN')")
    @Operation(summary = "Crews, their booked hours for the next days, scheduled work and budget")
    public Overview overview(@AuthenticationPrincipal CustomUserDetails user) {
        return resourceService.overview(user.getUser());
    }

    @GetMapping("/api/officer/resources/plan")
    @PreAuthorize("hasAnyRole('OFFICER', 'ADMIN')")
    @Operation(summary = "Preview an automatic crew allocation (nothing is saved)")
    public Plan preview(@AuthenticationPrincipal CustomUserDetails user) {
        return resourceService.preview(user.getUser());
    }

    @PostMapping("/api/officer/resources/plan/confirm")
    @PreAuthorize("hasAnyRole('OFFICER', 'ADMIN')")
    @Operation(summary = "Book the previewed allocation (all of it, or the listed complaints)")
    public Overview confirm(@AuthenticationPrincipal CustomUserDetails user, @RequestBody(required = false) ConfirmRequest request) {
        return resourceService.confirm(user.getUser(), request);
    }

    @PutMapping("/api/officer/assignments/{id}")
    @PreAuthorize("hasAnyRole('OFFICER', 'ADMIN')")
    @Operation(summary = "Move booked work to another crew, day or size")
    public Overview update(@AuthenticationPrincipal CustomUserDetails user, @PathVariable UUID id,
                           @Valid @RequestBody UpdateAssignmentRequest request) {
        return resourceService.update(user.getUser(), id, request);
    }

    @PostMapping("/api/officer/assignments/{id}/status")
    @PreAuthorize("hasAnyRole('OFFICER', 'ADMIN')")
    @Operation(summary = "Mark booked work in progress, done (resolves the report) or cancelled")
    public Overview setStatus(@AuthenticationPrincipal CustomUserDetails user, @PathVariable UUID id,
                              @Valid @RequestBody StatusRequest request) {
        return resourceService.setStatus(user.getUser(), id, request.status());
    }

    // ---- admin ----

    @GetMapping("/api/admin/crews")
    @PreAuthorize("hasRole('ADMIN')")
    public List<CrewView> crews() {
        return resourceService.allCrews();
    }

    @PostMapping("/api/admin/crews")
    @PreAuthorize("hasRole('ADMIN')")
    public CrewView createCrew(@Valid @RequestBody CrewRequest request) {
        return resourceService.saveCrew(null, request);
    }

    @PutMapping("/api/admin/crews/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public CrewView updateCrew(@PathVariable UUID id, @Valid @RequestBody CrewRequest request) {
        return resourceService.saveCrew(id, request);
    }

    @GetMapping("/api/admin/budgets")
    @PreAuthorize("hasRole('ADMIN')")
    public List<WardBudgetView> budgets() {
        return resourceService.wardBudgets();
    }

    @PutMapping("/api/admin/wards/{id}/budget")
    @PreAuthorize("hasRole('ADMIN')")
    public WardBudgetView setBudget(@PathVariable UUID id, @Valid @RequestBody BudgetRequest request) {
        return resourceService.setBudget(id, request);
    }
}
