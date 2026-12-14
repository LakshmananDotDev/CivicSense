package com.civisense.backend.entity;

import com.civisense.backend.entity.enums.ComplaintCategory;
import com.civisense.backend.entity.enums.ComplaintStatus;
import com.civisense.backend.entity.enums.PriorityLabel;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SQLDelete;
import org.hibernate.annotations.SQLRestriction;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "complaints", indexes = {
        @Index(name = "idx_complaint_ward", columnList = "ward_id"),
        @Index(name = "idx_complaint_status", columnList = "status")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@SQLDelete(sql = "UPDATE complaints SET is_deleted = true WHERE id = ?")
@SQLRestriction("is_deleted = false")
public class Complaint {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "citizen_id", nullable = false)
    private User citizen;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "ward_id", nullable = false)
    private Ward ward;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private ComplaintCategory category;

    @Column(columnDefinition = "TEXT", nullable = false)
    private String description;

    private String photoUrl;

    private Double latitude;
    private Double longitude;

    // --- Citizen-supplied context (all optional; older rows have nulls) ---
    /** Street, area and nearest landmark, e.g. "2nd Avenue, opposite KCS school". */
    private String landmark;

    /** Citizen says someone could be hurt right now. */
    private Boolean immediateDanger;

    /** Comma-separated codes, see ComplaintService.AFFECTED_LABELS. */
    private String affectedGroups;

    /** TODAY, FEW_DAYS, WEEK, MONTH or LONGER. */
    private String issueSince;

    @Column(length = 20)
    private String contactPhone;

    /** Resized JPEG as a data: URL (client keeps it under ~400 KB). */
    @Column(columnDefinition = "TEXT")
    private String photoData;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private ComplaintStatus status;

    private Double impactScore;

    @Enumerated(EnumType.STRING)
    private PriorityLabel priorityLabel;

    /** AI estimate of on-site crew hours (0.5-8). Null for reports scored before this existed. */
    private Double aiEstimatedHours;

    /** AI's short list of materials / equipment the job needs. */
    @Column(length = 255)
    private String aiResourcesNeeded;

    @Column(nullable = false, columnDefinition = "integer default 0")
    @Builder.Default
    private int aiRetryCount = 0;

    @CreationTimestamp
    @Column(updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    private Instant updatedAt;

    @Builder.Default
    @Column(nullable = false)
    private boolean isDeleted = false;
}
