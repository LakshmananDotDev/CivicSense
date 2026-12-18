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

    @org.springframework.beans.factory.annotation.Autowired
    private ResourceService resourceService;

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
                .landmark(blankToNull(request.landmark()))
                .immediateDanger(request.immediateDanger())
                .affectedGroups(request.affectedGroups() == null || request.affectedGroups().isEmpty()
                        ? null : String.join(",", new java.util.LinkedHashSet<>(request.affectedGroups())))
                .issueSince(blankToNull(request.issueSince()))
                .contactPhone(blankToNull(request.contactPhone()))
                .photoData(blankToNull(request.photoData()))
                .status(ComplaintStatus.PENDING_AI_REVIEW) // Initial status while AI processes
                .build();

        complaint = complaintRepository.saveAndFlush(complaint);
        
        // Start AI scoring only after this transaction commits: started earlier, the async thread
        // can look the complaint up before it exists and leave it stuck at PENDING_AI_REVIEW.
        UUID complaintId = complaint.getId();
        if (org.springframework.transaction.support.TransactionSynchronizationManager.isSynchronizationActive()) {
            org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
                    new org.springframework.transaction.support.TransactionSynchronization() {
                        @Override
                        public void afterCommit() {
                            self.scoreComplaintAsync(complaintId);
                        }
                    });
        } else {
            self.scoreComplaintAsync(complaintId);
        }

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

            // The citizen's own estimate of how long the problem has existed counts toward its age.
            daysSinceReported += issueSinceDays(complaint.getIssueSince());

            AiScoreRequest aiRequest = new AiScoreRequest(
                    complaint.getCategory().name(),
                    describeForAi(complaint),
                    complaint.getWard().getName(),
                    complaint.getWard().getPopulationDensity(),
                    complaint.getWard().getVulnerabilityScore(),
                    complaint.getWard().getSchoolCount(),
                    complaint.getWard().getHospitalCount(),
                    repeatCount,
                    daysSinceReported
            );

            // Call AI microservice
            AiMicroserviceClient.ScoreResult result = aiClient.scoreAndExplain(aiRequest);
            AiScoreResponse response = result.response();

            // Update complaint
            complaint.setImpactScore(response.impact_score());
            try {
                complaint.setPriorityLabel(PriorityLabel.valueOf(response.priority_label().toUpperCase()));
            } catch (Exception e) {
                complaint.setPriorityLabel(PriorityLabel.NEEDS_REVIEW);
            }
            complaint.setStatus(ComplaintStatus.SUBMITTED); // Moves out of PENDING_AI_REVIEW
            complaint.setAiEstimatedHours(response.estimated_crew_hours());
            complaint.setAiResourcesNeeded(response.resources_needed() != null && response.resources_needed().length() > 255
                    ? response.resources_needed().substring(0, 255) : response.resources_needed());
            if (result.fallback()) {
                // AI service was unreachable: count the attempt so the retry sweep re-scores it later
                complaint.setAiRetryCount(complaint.getAiRetryCount() + 1);
            } else {
                complaint.setAiRetryCount(0);
            }
            complaintRepository.save(complaint);

            // Save the explanation, or refresh it when this run is a retry
            ComplaintExplanation explanation = explanationRepository.findByComplaintId(complaintId)
                    .orElseGet(() -> ComplaintExplanation.builder().complaint(complaint).build());
            explanation.setLlmRationale(response.llm_rationale());
            explanation.setRecommendedAction(response.recommended_action());
            try {
                explanation.setCouncilVotes(response.council_votes() == null || response.council_votes().isEmpty() ? null
                        : new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(response.council_votes()));
            } catch (Exception ex) {
                explanation.setCouncilVotes(null);
            }
            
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

            explanation.setPolicyCitations(
                    response.policy_citations() != null && !response.policy_citations().isEmpty()
                            ? String.join(" | ", response.policy_citations())
                            : null);

            explanationRepository.save(explanation);
            logger.info("AI scoring completed for complaint {} (fallback={})", complaintId, result.fallback());

        } catch (Exception e) {
            logger.error("Async AI scoring failed for complaint {}: {}", complaintId, e.getMessage());
            // Fail gracefully in DB
            complaintRepository.findById(complaintId).ifPresent(c -> {
                c.setStatus(ComplaintStatus.SUBMITTED);
                c.setPriorityLabel(PriorityLabel.NEEDS_REVIEW);
                c.setAiRetryCount(c.getAiRetryCount() + 1);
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
                complaint.getUpdatedAt(),
                complaint.getLandmark(),
                complaint.getImmediateDanger(),
                splitGroups(complaint.getAffectedGroups()),
                complaint.getIssueSince(),
                complaint.getPhotoData() != null,
                resourceService.scheduledDate(complaint.getId())
        );
    }

    // ---------------- Citizen context helpers ----------------

    /** Plain-English wording the AI's keyword features and hazard rule can pick up. */
    public static final java.util.Map<String, String> AFFECTED_LABELS = java.util.Map.of(
            "CHILDREN_SCHOOL", "children and a school",
            "ELDERLY_DISABLED", "elderly or disabled people",
            "HOSPITAL_AMBULANCE", "a hospital or ambulance route",
            "PEDESTRIANS", "pedestrians",
            "TRAFFIC", "vehicle traffic",
            "HOMES", "nearby homes",
            "BUSINESSES", "shops and businesses"
    );

    public static List<String> splitGroups(String csv) {
        if (csv == null || csv.isBlank()) return List.of();
        return java.util.Arrays.stream(csv.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static int issueSinceDays(String issueSince) {
        if (issueSince == null) return 0;
        return switch (issueSince) {
            case "FEW_DAYS" -> 2;
            case "WEEK" -> 7;
            case "MONTH" -> 30;
            case "LONGER" -> 60;
            default -> 0;
        };
    }

    /** Description sent to the AI: the citizen's text plus the structured answers, in words. */
    static String describeForAi(Complaint c) {
        StringBuilder sb = new StringBuilder(c.getDescription().trim());
        if (c.getLandmark() != null) {
            sb.append("\nLocation: ").append(c.getLandmark()).append('.');
        }
        List<String> groups = splitGroups(c.getAffectedGroups());
        if (!groups.isEmpty()) {
            sb.append("\nAffects: ")
              .append(groups.stream().map(g -> AFFECTED_LABELS.getOrDefault(g, g)).collect(Collectors.joining(", ")))
              .append('.');
        }
        if (Boolean.TRUE.equals(c.getImmediateDanger())) {
            sb.append("\nThe citizen reports immediate danger to people.");
        }
        return sb.toString();
    }
}
