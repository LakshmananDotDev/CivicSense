package com.civisense.backend.repository;

import com.civisense.backend.entity.Complaint;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Repository
public interface ComplaintRepository extends JpaRepository<Complaint, UUID> {
    
    List<Complaint> findByCitizenIdOrderByCreatedAtDesc(UUID citizenId);
    
    List<Complaint> findByWardId(UUID wardId);
    
    int countByWardIdAndCategoryAndCreatedAtAfter(UUID wardId, com.civisense.backend.entity.enums.ComplaintCategory category, Instant date);

    List<Complaint> findByPriorityLabelAndAiRetryCountLessThan(
            com.civisense.backend.entity.enums.PriorityLabel priorityLabel, int maxRetries);

    List<Complaint> findByStatusAndUpdatedAtBefore(
            com.civisense.backend.entity.enums.ComplaintStatus status, Instant cutoff);
}
