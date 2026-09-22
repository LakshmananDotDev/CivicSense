package com.civisense.backend.repository;

import com.civisense.backend.entity.OfficerAction;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.UUID;

@Repository
public interface OfficerActionRepository extends JpaRepository<OfficerAction, UUID> {
}
