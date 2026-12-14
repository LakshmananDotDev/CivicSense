package com.civisense.backend.repository;

import com.civisense.backend.entity.Crew;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface CrewRepository extends JpaRepository<Crew, UUID> {
    List<Crew> findByWardIdOrderByNameAsc(UUID wardId);
    List<Crew> findAllByOrderByNameAsc();
}
