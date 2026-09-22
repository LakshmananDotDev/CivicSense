package com.civisense.backend.repository;

import com.civisense.backend.entity.ComplaintExplanation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface ComplaintExplanationRepository extends JpaRepository<ComplaintExplanation, UUID> {
    Optional<ComplaintExplanation> findByComplaintId(UUID complaintId);
}
