package com.civisense.backend.controller;

import com.civisense.backend.dto.AdminAnalyticsResponse;
import com.civisense.backend.dto.AdminAuditLogResponse;
import com.civisense.backend.dto.OfficerCreateRequest;
import com.civisense.backend.dto.OfficerResponse;
import com.civisense.backend.dto.WardRequest;
import com.civisense.backend.dto.WardResponse;
import com.civisense.backend.service.AdminService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/admin")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Administrator", description = "Endpoints for platform administration and analytics")
@SecurityRequirement(name = "bearerAuth")
public class AdminController {

    private final AdminService adminService;

    public AdminController(AdminService adminService) {
        this.adminService = adminService;
    }

    @PostMapping("/wards")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create a new ward")
    public WardResponse createWard(@Valid @RequestBody WardRequest request) {
        return adminService.createWard(request);
    }

    @GetMapping("/wards")
    @Operation(summary = "List all wards")
    public List<WardResponse> getAllWards() {
        return adminService.getAllWards();
    }

    @PostMapping("/officers")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create a new officer account and assign a ward")
    public OfficerResponse createOfficer(@Valid @RequestBody OfficerCreateRequest request) {
        return adminService.createOfficer(request);
    }

    @GetMapping("/officers")
    @Operation(summary = "List all officer accounts")
    public List<OfficerResponse> getAllOfficers() {
        return adminService.getAllOfficers();
    }

    @GetMapping("/analytics")
    @Operation(summary = "Get system analytics including override rate")
    public AdminAnalyticsResponse getAnalytics() {
        return adminService.getAnalytics();
    }

    @GetMapping("/audit-log")
    @Operation(summary = "Get audit log of all officer actions")
    public List<AdminAuditLogResponse> getAuditLog() {
        return adminService.getAuditLog();
    }
}
