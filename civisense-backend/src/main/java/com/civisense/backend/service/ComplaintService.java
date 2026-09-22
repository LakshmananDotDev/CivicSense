package com.civisense.backend.service;

import com.civisense.backend.client.AiMicroserviceClient;
import com.civisense.backend.dto.AiScoreRequest;
import com.civisense.backend.dto.AiScoreResponse;
import com.civisense.backend.dto.ComplaintSimpleResponse;
import com.civisense.backend.dto.ComplaintSubmitRequest;
import com.civisense.backend.entity.Complaint;
import com.civisense.backend.entity.ComplaintExplanation;
import com.civisense.backend.entity.User;
import com.civisense.backend.entity.Ward;
import com.civisense.backend.entity.enums.ComplaintStatus;
import com.civisense.backend.entity.enums.PriorityLabel;
import com.civisense.backend.repository.ComplaintExplanationRepository;
import com.civisense.backend.repository.ComplaintRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class ComplaintService {

    private static final Logger logger = LoggerFactory.getLogger(ComplaintService.class);
    
    private final ComplaintRepository complaintRepository;
    private final ComplaintExplanationRepository explanationRepository;
    private final AiMicroserviceClient aiClient;
    private final com.civisense.backend.repository.WardRepository wardRepository;

    public ComplaintService(ComplaintRepository complaintRepository, 
                            ComplaintExplanationRepository explanationRepository, 
                            AiMicroserviceClient aiClient,
                            com.civisense.backend.repository.WardRepository wardRepository) {
        this.complaintRepository = complaintRepository;
        this.explanationRepository = explanationRepository;
        this.aiClient = aiClient;
        this.wardRepository = wardRepository;
    }

    @org.springframework.beans.factory.annotation.Autowired
    @org.springframework.context.annotation.Lazy
    private ComplaintService self;

    @Transactional
    public ComplaintSimpleResponse submitComplaint(User citizen, ComplaintSubmitRequest request) {
        Ward ward = wardRepository.findById(request.wardId())
                .orElseThrow(() -> new IllegalArgumentException("Ward not found"));

        Complaint complaint = Complaint.builder()
                .citizen(citizen)
                .ward(ward)
                .category(request.category())
                .description(request.description())
                .latitude(request.latitude())
                .longitude(request.longitude())
                .status(ComplaintStatus.PENDING_AI_REVIEW) // Initial status while AI processes
                .build();

        complaint = complaintRepository.saveAndFlush(complaint);
        
        // Trigger Async AI Scoring properly through proxy
        self.scoreComplaintAsync(complaint.getId());

        return mapToSimpleResponse(complaint);
    }

    @Async
    @Transactional
    public void scoreComplaintAsync(UUID complaintId) {
        try {
            // Retrieve complaint (in a new transaction since this is async)
            Complaint complaint = complaintRepository.findById(complaintId)
                    .orElseThrow(() -> new IllegalArgumentException("Complaint not found after async trigger"));

            // Build request for AI microservice
            Instant createdAt = complaint.getCreatedAt() != null ? complaint.getCreatedAt() : Instant.now();
            int daysSinceReported = (int) ChronoUnit.DAYS.between(createdAt, Instant.now());
            int repeatCount = complaintRepository.countByWardIdAndCategoryAndCreatedAtAfter(
                    complaint.getWard().getId(), 
                    complaint.getCategory(), 
                    Instant.now().minus(30, ChronoUnit.DAYS)
            ) - 1; // Subtract the current one
            if(repeatCount < 0) repeatCount = 0;

            AiScoreRequest aiRequest = new AiScoreRequest(
                    complaint.getCategory().name(),
                    complaint.getDescription(),
                    complaint.getWard().getName(),
                    complaint.getWard().getPopulationDensity(),
                    complaint.getWard().getVulnerabilityScore(),
                    complaint.getWard().getSchoolCount(),
                    complaint.getWard().getHospitalCount(),
                    repeatCount,
                    daysSinceReported
            );

            // Call AI microservice
            AiScoreResponse response = aiClient.scoreAndExplain(aiRequest);

            // Update complaint
            complaint.setImpactScore(response.impact_score());
            try {
                complaint.setPriorityLabel(PriorityLabel.valueOf(response.priority_label().toUpperCase()));
            } catch (Exception e) {
                complaint.setPriorityLabel(PriorityLabel.NEEDS_REVIEW);
            }
            complaint.setStatus(ComplaintStatus.SUBMITTED); // Moves out of PENDING_AI_REVIEW
            complaintRepository.save(complaint);

            // Save explanation
            ComplaintExplanation explanation = ComplaintExplanation.builder()
                    .complaint(complaint)
                    .llmRationale(response.llm_rationale())
                    .recommendedAction(response.recommended_action())
                    .build();
            
            // Map SHAP features to string for simplicity in MVP (or use a JSON column)
            if (response.shap_features() != null) {
                try {
                    com.fasterxml.jackson.databind.ObjectMapper mapper = new com.fasterxml.jackson.databind.ObjectMapper();
                    explanation.setTopShapFeatures(mapper.writeValueAsString(response.shap_features()));
                } catch (Exception ex) {
                    explanation.setTopShapFeatures("[]");
                }
            } else {
                explanation.setTopShapFeatures("[]");
            }

            if (response.policy_citations() != null && !response.policy_citations().isEmpty()) {
                explanation.setPolicyCitations(String.join(" | ", response.policy_citations()));
            }

            explanationRepository.save(explanation);
            logger.info("AI scoring completed for complaint {}", complaintId);

        } catch (Exception e) {
            logger.error("Async AI scoring failed for complaint {}: {}", complaintId, e.getMessage());
            // Fail gracefully in DB
            complaintRepository.findById(complaintId).ifPresent(c -> {
                c.setStatus(ComplaintStatus.SUBMITTED);
                c.setPriorityLabel(PriorityLabel.NEEDS_REVIEW);
                complaintRepository.save(c);
            });
        }
    }

    @Transactional(readOnly = true)
    public List<ComplaintSimpleResponse> getCitizenComplaints(User citizen) {
        return complaintRepository.findByCitizenIdOrderByCreatedAtDesc(citizen.getId())
                .stream()
                .map(this::mapToSimpleResponse)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public ComplaintSimpleResponse getComplaint(UUID id) {
        Complaint complaint = complaintRepository.findById(id)
                .orElseThrow(() -> new java.util.NoSuchElementException("Complaint not found"));
        return mapToSimpleResponse(complaint);
    }

    private ComplaintSimpleResponse mapToSimpleResponse(Complaint complaint) {
        return new ComplaintSimpleResponse(
                complaint.getId(),
                complaint.getCategory(),
                complaint.getDescription(),
                complaint.getPhotoUrl(),
                complaint.getLatitude(),
                complaint.getLongitude(),
                complaint.getStatus(),
                complaint.getWard().getName(),
                complaint.getCreatedAt(),
                complaint.getUpdatedAt()
        );
    }
}
