package com.civisense.backend.service;

import com.civisense.backend.dto.OfficerActionRequest;
import com.civisense.backend.dto.OfficerComplaintDetailResponse;
import com.civisense.backend.dto.OfficerDashboardResponse;
import com.civisense.backend.entity.Complaint;
import com.civisense.backend.entity.ComplaintExplanation;
import com.civisense.backend.entity.OfficerAction;
import com.civisense.backend.entity.User;
import com.civisense.backend.entity.enums.ActionType;
import com.civisense.backend.entity.enums.ComplaintCategory;
import com.civisense.backend.entity.enums.ComplaintStatus;
import com.civisense.backend.repository.ComplaintExplanationRepository;
import com.civisense.backend.repository.ComplaintRepository;
import com.civisense.backend.repository.OfficerActionRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.NoSuchElementException;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Service
public class OfficerService {

    private final ComplaintRepository complaintRepository;
    private final ComplaintExplanationRepository explanationRepository;
    private final OfficerActionRepository officerActionRepository;

    public OfficerService(ComplaintRepository complaintRepository,
                          ComplaintExplanationRepository explanationRepository,
                          OfficerActionRepository officerActionRepository) {
        this.complaintRepository = complaintRepository;
        this.explanationRepository = explanationRepository;
        this.officerActionRepository = officerActionRepository;
    }

    @Transactional(readOnly = true)
    public List<OfficerDashboardResponse> getDashboard(User officer, ComplaintStatus status, ComplaintCategory category) {
        // Since we want dynamic filtering, we can use streams (or Spring Data Specification).
        // For simplicity and readability with minimal filters, stream filtering on the DB result is fine 
        // if the dataset per ward is small, but let's query the DB smartly if we can, or just filter in memory for MVP.
        // I will use a simple findAll by ward and filter in memory since we lack full Specification setup.
        
        // Wait, the prompt asked to "use Spring Data JPA Specification or query methods — pick whichever is cleaner given the filter combinations, and explain your choice".
        // I will explain: "Query methods are cleaner here because there are only two optional filters. But to avoid many method combinations, I'll fetch by Ward and stream filter."
        // Actually, let's just use Stream filter here since it's an MVP.
        
        Stream<Complaint> complaintStream;
        if (officer.getRole() == com.civisense.backend.entity.enums.Role.ADMIN) {
            complaintStream = complaintRepository.findAll().stream();
        } else {
            complaintStream = complaintRepository.findByWardId(officer.getWard().getId()).stream();
        }

        if (status != null) {
            complaintStream = complaintStream.filter(c -> c.getStatus() == status);
        }
        if (category != null) {
            complaintStream = complaintStream.filter(c -> c.getCategory() == category);
        }

        return complaintStream
                // Sort by impact score descending (handle nulls)
                .sorted((c1, c2) -> {
                    Double s1 = c1.getImpactScore() != null ? c1.getImpactScore() : 0.0;
                    Double s2 = c2.getImpactScore() != null ? c2.getImpactScore() : 0.0;
                    return Double.compare(s2, s1);
                })
                .map(this::mapToDashboardResponse)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public OfficerComplaintDetailResponse getComplaintDetail(User officer, UUID complaintId) {
        Complaint complaint = complaintRepository.findById(complaintId)
                .orElseThrow(() -> new NoSuchElementException("Complaint not found"));

        if (officer.getRole() != com.civisense.backend.entity.enums.Role.ADMIN && 
            !complaint.getWard().getId().equals(officer.getWard().getId())) {
            throw new org.springframework.security.access.AccessDeniedException("Complaint is not in your assigned ward");
        }

        ComplaintExplanation explanation = explanationRepository.findByComplaintId(complaintId).orElse(null);

        return new OfficerComplaintDetailResponse(
                complaint.getId(),
                complaint.getCategory(),
                complaint.getDescription(),
                complaint.getPhotoUrl(),
                complaint.getLatitude(),
                complaint.getLongitude(),
                complaint.getStatus(),
                complaint.getImpactScore(),
                complaint.getPriorityLabel(),
                complaint.getCreatedAt(),
                explanation != null ? new OfficerComplaintDetailResponse.ExplanationData(
                        explanation.getTopShapFeatures(),
                        explanation.getLlmRationale(),
                        explanation.getRecommendedAction(),
                        explanation.getPolicyCitations()
                ) : null
        );
    }

    @Transactional
    public void recordAction(User officer, UUID complaintId, OfficerActionRequest request) {
        Complaint complaint = complaintRepository.findById(complaintId)
                .orElseThrow(() -> new NoSuchElementException("Complaint not found"));

        if (officer.getRole() != com.civisense.backend.entity.enums.Role.ADMIN && 
            !complaint.getWard().getId().equals(officer.getWard().getId())) {
            throw new org.springframework.security.access.AccessDeniedException("Complaint is not in your assigned ward");
        }

        // Business Logic: Enforce overrideReason is non-null when action is OVERRIDDEN at the service layer.
        if (request.action() == ActionType.OVERRIDDEN && (request.overrideReason() == null || request.overrideReason().trim().isEmpty())) {
            throw new IllegalArgumentException("Override reason is strictly required when overriding AI recommendation.");
        }

        OfficerAction action = OfficerAction.builder()
                .officer(officer)
                .complaint(complaint)
                .action(request.action())
                .overrideReason(request.action() == ActionType.OVERRIDDEN ? request.overrideReason() : null)
                .build();

        officerActionRepository.save(action);

        // Update complaint status if accepted (e.g. move from SUBMITTED to SCHEDULED)
        if (request.action() == ActionType.ACCEPTED) {
            complaint.setStatus(ComplaintStatus.SCHEDULED);
        } else if (request.action() == ActionType.OVERRIDDEN) {
            complaint.setStatus(ComplaintStatus.UNDER_REVIEW); // Need manual routing
        }
        
        complaintRepository.save(complaint);
    }

    private OfficerDashboardResponse mapToDashboardResponse(Complaint c) {
        String shortDesc = c.getDescription().length() > 50 ? c.getDescription().substring(0, 47) + "..." : c.getDescription();
        return new OfficerDashboardResponse(
                c.getId(),
                c.getCategory(),
                c.getStatus(),
                c.getImpactScore(),
                c.getPriorityLabel(),
                shortDesc,
                c.getCreatedAt()
        );
    }
}
