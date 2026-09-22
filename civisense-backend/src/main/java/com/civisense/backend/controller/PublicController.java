package com.civisense.backend.controller;

import com.civisense.backend.dto.WardResponse;
import com.civisense.backend.service.AdminService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/public")
@Tag(name = "Public Endpoints", description = "Endpoints accessible without authentication")
public class PublicController {

    private final AdminService adminService;

    public PublicController(AdminService adminService) {
        this.adminService = adminService;
    }

    @GetMapping("/wards")
    @Operation(summary = "List all wards (public)")
    public List<WardResponse> getAllWards() {
        return adminService.getAllWards();
    }
}
