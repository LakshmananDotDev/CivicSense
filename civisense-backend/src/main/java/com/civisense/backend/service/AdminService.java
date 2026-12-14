package com.civisense.backend.service;

import com.civisense.backend.dto.AdminAnalyticsResponse;
import com.civisense.backend.dto.AdminAuditLogResponse;
import com.civisense.backend.dto.OfficerCreateRequest;
import com.civisense.backend.dto.OfficerResponse;
import com.civisense.backend.dto.WardRequest;
import com.civisense.backend.dto.WardResponse;
import com.civisense.backend.entity.Complaint;
import com.civisense.backend.entity.OfficerAction;
import com.civisense.backend.entity.User;
import com.civisense.backend.entity.Ward;
import com.civisense.backend.entity.enums.ActionType;
import com.civisense.backend.entity.enums.ComplaintStatus;
import com.civisense.backend.entity.enums.Role;
import com.civisense.backend.repository.ComplaintRepository;
import com.civisense.backend.repository.OfficerActionRepository;
import com.civisense.backend.repository.UserRepository;
import com.civisense.backend.repository.WardRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class AdminService {

    private final WardRepository wardRepository;
    private final UserRepository userRepository;
    private final ComplaintRepository complaintRepository;
    private final OfficerActionRepository officerActionRepository;
    private final PasswordEncoder passwordEncoder;

    public AdminService(WardRepository wardRepository,
                        UserRepository userRepository,
                        ComplaintRepository complaintRepository,
                        OfficerActionRepository officerActionRepository,
                        PasswordEncoder passwordEncoder) {
        this.wardRepository = wardRepository;
        this.userRepository = userRepository;
        this.complaintRepository = complaintRepository;
        this.officerActionRepository = officerActionRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Transactional
    public WardResponse createWard(WardRequest request) {
        Ward ward = Ward.builder()
                .name(request.name())
                .populationDensity(request.populationDensity())
                .vulnerabilityScore(request.vulnerabilityScore())
                .schoolCount(request.schoolCount())
                .hospitalCount(request.hospitalCount())
                .build();
        ward = wardRepository.save(ward);
        return mapToWardResponse(ward);
    }

    @Transactional(readOnly = true)
    public List<WardResponse> getAllWards() {
        return wardRepository.findAll().stream()
                .map(this::mapToWardResponse)
                .collect(Collectors.toList());
    }

    @Transactional
    public OfficerResponse createOfficer(OfficerCreateRequest request) {
        if (userRepository.findByEmail(request.email()).isPresent()) {
            throw new IllegalArgumentException("Email already in use");
        }

        Ward ward = wardRepository.findById(request.wardId())
                .orElseThrow(() -> new IllegalArgumentException("Ward not found"));

        User officer = User.builder()
                .email(request.email())
                .passwordHash(passwordEncoder.encode(request.password()))
                .role(Role.OFFICER)
                .ward(ward)
                .fullName(request.email().split("@")[0])
                .build();

        officer = userRepository.save(officer);
        return mapToOfficerResponse(officer);
    }

    @Transactional(readOnly = true)
    public List<OfficerResponse> getAllOfficers() {
        return userRepository.findByRole(Role.OFFICER).stream()
                .map(this::mapToOfficerResponse)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public AdminAnalyticsResponse getAnalytics() {
        List<Complaint> allComplaints = complaintRepository.findAll();
        long totalComplaints = allComplaints.size();

        Map<UUID, Long> complaintsPerWard = allComplaints.stream()
                .collect(Collectors.groupingBy(c -> c.getWard().getId(), Collectors.counting()));

        Map<UUID, String> wardNames = wardRepository.findAll().stream()
                .collect(Collectors.toMap(Ward::getId, Ward::getName));

        // Avg resolution time (days) for RESOLVED complaints
        double avgResolutionTime = allComplaints.stream()
                .filter(c -> c.getStatus() == ComplaintStatus.RESOLVED && c.getUpdatedAt() != null)
                .mapToLong(c -> ChronoUnit.DAYS.between(c.getCreatedAt(), c.getUpdatedAt()))
                .average()
                .orElse(0.0);

        // Override rate (% of AI recommendations officers disagreed with)
        List<OfficerAction> allActions = officerActionRepository.findAll();
        // Only accept/override decisions count; crew scheduling actions are not AI verdicts.
        long totalActions = allActions.stream()
                .filter(a -> a.getAction() == ActionType.ACCEPTED || a.getAction() == ActionType.OVERRIDDEN)
                .count();
        long overrideCount = allActions.stream()
                .filter(a -> a.getAction() == ActionType.OVERRIDDEN)
                .count();

        double overrideRate = totalActions == 0 ? 0.0 : ((double) overrideCount / totalActions) * 100.0;

        return new AdminAnalyticsResponse(
                totalComplaints,
                complaintsPerWard,
                wardNames,
                avgResolutionTime,
                overrideRate
        );
    }

    @Transactional(readOnly = true)
    public List<AdminAuditLogResponse> getAuditLog() {
        return officerActionRepository.findAll().stream()
                .map(a -> new AdminAuditLogResponse(
                        a.getId(),
                        a.getOfficer().getId(),
                        a.getOfficer().getEmail(),
                        a.getComplaint().getId(),
                        a.getAction(),
                        a.getOverrideReason(),
                        a.getCreatedAt()
                ))
                .collect(Collectors.toList());
    }

    private WardResponse mapToWardResponse(Ward ward) {
        return new WardResponse(
                ward.getId(),
                ward.getName(),
                ward.getPopulationDensity(),
                ward.getVulnerabilityScore(),
                ward.getSchoolCount(),
                ward.getHospitalCount()
        );
    }

    private OfficerResponse mapToOfficerResponse(User officer) {
        Ward ward = officer.getWard();
        return new OfficerResponse(
                officer.getId(),
                officer.getEmail(),
                officer.getRole().name(),
                ward != null ? ward.getId() : null,
                ward != null ? ward.getName() : null
        );
    }
}
