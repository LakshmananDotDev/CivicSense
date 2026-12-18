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

import com.civisense.backend.entity.enums.PriorityLabel;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Service
public class OfficerService {

    private final ComplaintRepository complaintRepository;
    private final ComplaintExplanationRepository explanationRepository;
    private final OfficerActionRepository officerActionRepository;

    @org.springframework.beans.factory.annotation.Autowired
    private ResourceService resourceService;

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

        Instant now = Instant.now();
        List<Complaint> ranked = complaintStream
                .sorted(rankComparator(now))
                .collect(Collectors.toList());

        // Rank numbers count only complaints that still need an officer's decision.
        List<OfficerDashboardResponse> result = new ArrayList<>(ranked.size());
        int nextRank = 1;
        for (Complaint c : ranked) {
            Integer rank = statusGroup(c) == 0 ? nextRank++ : null;
            result.add(mapToDashboardResponse(c, rank, now));
        }
        return result;
    }

    // ---------------- Ranking ----------------
    // Order, from most to least important:
    //  1. Still needs a decision (submitted / under review / awaiting AI), then scheduled, then resolved.
    //  1b. Citizen reports immediate danger.
    //  2. Priority: HIGH, then NEEDS_REVIEW (AI couldn't decide, a human must look), MEDIUM, LOW.
    //  3. Past its response target before on time.
    //  4. Higher AI impact score.
    //  5. Waiting longer.
    // Response targets follow the policy documents: 24 h for safety/school/garbage issues,
    // 72 h for amenities, and a week for routine work.

    private static final Map<PriorityLabel, Duration> RESPONSE_TARGET = new EnumMap<>(Map.of(
            PriorityLabel.HIGH, Duration.ofHours(24),
            PriorityLabel.NEEDS_REVIEW, Duration.ofHours(24),
            PriorityLabel.MEDIUM, Duration.ofHours(72),
            PriorityLabel.LOW, Duration.ofDays(7)
    ));

    static int statusGroup(Complaint c) {
        if (c.getStatus() == ComplaintStatus.RESOLVED) return 2;
        if (c.getStatus() == ComplaintStatus.SCHEDULED) return 1;
        return 0;
    }

    private static int priorityTier(PriorityLabel p) {
        if (p == null) return 1; // still being scored: treat like needs review
        return switch (p) {
            case HIGH -> 0;
            case NEEDS_REVIEW -> 1;
            case MEDIUM -> 2;
            case LOW -> 3;
        };
    }

    private static Instant createdAtOrNow(Complaint c, Instant now) {
        return c.getCreatedAt() != null ? c.getCreatedAt() : now;
    }

    static Instant dueAt(Complaint c, Instant now) {
        PriorityLabel p = c.getPriorityLabel() != null ? c.getPriorityLabel() : PriorityLabel.NEEDS_REVIEW;
        return createdAtOrNow(c, now).plus(RESPONSE_TARGET.get(p));
    }

    private static boolean isOverdue(Complaint c, Instant now) {
        return statusGroup(c) == 0 && now.isAfter(dueAt(c, now));
    }

    static Comparator<Complaint> rankComparator(Instant now) {
        return Comparator.comparingInt(OfficerService::statusGroup).thenComparing(urgencyComparator(now));
    }

    /** Ranking without the decision-status grouping: used to order crew work. */
    static Comparator<Complaint> urgencyComparator(Instant now) {
        return Comparator
                // Someone could get hurt right now: ahead of everything else still open.
                .<Complaint, Boolean>comparing(c -> !Boolean.TRUE.equals(c.getImmediateDanger()))
                .thenComparingInt(c -> priorityTier(c.getPriorityLabel()))
                .thenComparing(c -> !isOverdue(c, now))
                .thenComparing(c -> c.getImpactScore() != null ? c.getImpactScore() : 0.0, Comparator.reverseOrder())
                .thenComparing(c -> createdAtOrNow(c, now));
    }

    private static String humanDuration(Duration d) {
        long hours = Math.max(0, d.toHours());
        if (hours < 1) return "under an hour";
        if (hours < 48) return hours + (hours == 1 ? " hour" : " hours");
        return (hours / 24) + " days";
    }

    private static List<String> rankReasons(Complaint c, Instant now) {
        List<String> reasons = new ArrayList<>();
        PriorityLabel p = c.getPriorityLabel();
        if (statusGroup(c) == 2) {
            reasons.add("Resolved");
            return reasons;
        }
        if (statusGroup(c) == 1) reasons.add("Already scheduled for work");
        if (statusGroup(c) == 0 && Boolean.TRUE.equals(c.getImmediateDanger())) {
            reasons.add("Citizen reports immediate danger");
        }

        if (p == null || c.getStatus() == ComplaintStatus.PENDING_AI_REVIEW) {
            reasons.add("AI analysis still running");
        } else if (p == PriorityLabel.NEEDS_REVIEW) {
            reasons.add("AI could not decide: needs your judgement");
        } else {
            reasons.add(switch (p) {
                case HIGH -> "High priority";
                case MEDIUM -> "Medium priority";
                default -> "Low priority";
            });
        }

        if (statusGroup(c) == 0) {
            Duration toDue = Duration.between(now, dueAt(c, now));
            if (toDue.isNegative()) {
                reasons.add("Overdue by " + humanDuration(toDue.negated()));
            } else {
                reasons.add("Respond within " + humanDuration(toDue));
            }
        }
        if (c.getImpactScore() != null) {
            reasons.add("AI impact score " + Math.round(c.getImpactScore()) + "/100");
        }
        if (c.getStatus() == ComplaintStatus.UNDER_REVIEW) {
            reasons.add("AI recommendation was overridden");
        }
        return reasons;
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
                        explanation.getPolicyCitations(),
                        explanation.getCouncilVotes()
                ) : null,
                complaint.getWard() != null ? complaint.getWard().getName() : null,
                complaint.getLandmark(),
                complaint.getImmediateDanger(),
                ComplaintService.splitGroups(complaint.getAffectedGroups()),
                complaint.getIssueSince(),
                complaint.getContactPhone(),
                complaint.getPhotoData(),
                resourceService.workInfo(complaint)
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

        if (request.action() != ActionType.ACCEPTED && request.action() != ActionType.OVERRIDDEN) {
            throw new IllegalArgumentException("Use the resources endpoints to schedule or complete work.");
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

    private OfficerDashboardResponse mapToDashboardResponse(Complaint c, Integer rank, Instant now) {
        String shortDesc = c.getDescription().length() > 120 ? c.getDescription().substring(0, 117) + "..." : c.getDescription();
        return new OfficerDashboardResponse(
                c.getId(),
                c.getCategory(),
                c.getStatus(),
                c.getImpactScore(),
                c.getPriorityLabel(),
                shortDesc,
                c.getCreatedAt(),
                rank,
                statusGroup(c) == 0 ? dueAt(c, now) : null,
                isOverdue(c, now),
                Duration.between(createdAtOrNow(c, now), now).toHours(),
                rankReasons(c, now),
                c.getWard() != null ? c.getWard().getName() : null,
                c.getLatitude(),
                c.getLongitude()
        );
    }
}
