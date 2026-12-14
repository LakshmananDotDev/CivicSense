package com.civisense.backend.service;

import com.civisense.backend.client.AiMicroserviceClient;
import com.civisense.backend.entity.Complaint;
import com.civisense.backend.entity.enums.ComplaintStatus;
import com.civisense.backend.entity.enums.PriorityLabel;
import com.civisense.backend.repository.ComplaintRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.UUID;

/**
 * Complaints are scored asynchronously. When the AI microservice is down the complaint is
 * stamped NEEDS_REVIEW and would otherwise stay that way forever, so this sweep re-triggers
 * scoring for them once the service answers again.
 */
@Service
public class AiScoringRetryService {

    private static final Logger logger = LoggerFactory.getLogger(AiScoringRetryService.class);

    private static final int MAX_RETRIES = 3;
    private static final long MIN_AGE_SECONDS = 90;
    private static final long STUCK_PENDING_SECONDS = 600;

    private final ComplaintRepository complaintRepository;
    private final AiMicroserviceClient aiClient;
    private final ComplaintService complaintService;

    public AiScoringRetryService(ComplaintRepository complaintRepository,
                                 AiMicroserviceClient aiClient,
                                 ComplaintService complaintService) {
        this.complaintRepository = complaintRepository;
        this.aiClient = aiClient;
        this.complaintService = complaintService;
    }

    @Scheduled(
            initialDelayString = "${civisense.ai.retry-initial-delay-ms:120000}",
            fixedDelayString = "${civisense.ai.retry-interval-ms:120000}")
    public void reScoreComplaintsLeftAtNeedsReview() {
        if (!aiClient.isHealthy()) {
            logger.debug("AI microservice is not reachable; skipping re-scoring sweep");
            return;
        }

        Instant now = Instant.now();
        Instant retryCutoff = now.minusSeconds(MIN_AGE_SECONDS);

        List<Complaint> candidates = new ArrayList<>();
        candidates.addAll(complaintRepository.findByPriorityLabelAndAiRetryCountLessThan(
                PriorityLabel.NEEDS_REVIEW, MAX_RETRIES));
        candidates.addAll(complaintRepository.findByStatusAndUpdatedAtBefore(
                ComplaintStatus.PENDING_AI_REVIEW, now.minusSeconds(STUCK_PENDING_SECONDS)));

        List<UUID> due = new ArrayList<>(new LinkedHashSet<>(candidates.stream()
                .filter(c -> c.getUpdatedAt() == null || c.getUpdatedAt().isBefore(retryCutoff))
                .map(Complaint::getId)
                .toList()));

        if (due.isEmpty()) {
            return;
        }

        logger.info("Re-triggering AI scoring for {} complaint(s) left at NEEDS_REVIEW or PENDING_AI_REVIEW", due.size());
        due.forEach(complaintService::scoreComplaintAsync);
    }
}
