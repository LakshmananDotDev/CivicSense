package com.civisense.backend.repository;

import com.civisense.backend.entity.WorkAssignment;
import com.civisense.backend.entity.enums.AssignmentStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface WorkAssignmentRepository extends JpaRepository<WorkAssignment, UUID> {
    List<WorkAssignment> findByCrewWardId(UUID wardId);
    List<WorkAssignment> findByComplaintIdOrderByCreatedAtDesc(UUID complaintId);
    Optional<WorkAssignment> findFirstByComplaintIdAndStatusInOrderByCreatedAtDesc(UUID complaintId, Collection<AssignmentStatus> statuses);
}
