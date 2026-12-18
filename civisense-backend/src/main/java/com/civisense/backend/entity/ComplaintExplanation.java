package com.civisense.backend.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.SQLDelete;
import org.hibernate.annotations.SQLRestriction;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "complaint_explanations")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@SQLDelete(sql = "UPDATE complaint_explanations SET is_deleted = true WHERE id = ?")
@SQLRestriction("is_deleted = false")
public class ComplaintExplanation {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "complaint_id", nullable = false, unique = true)
    private Complaint complaint;

    // Using JSON type mapped via Hibernate 6 @JdbcTypeCode
    // This is simpler for MVP than managing @ElementCollection and a separate join table
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(columnDefinition = "jsonb")
    private String topShapFeatures;

    @Column(columnDefinition = "TEXT")
    private String policyCitations;

    @Column(columnDefinition = "TEXT")
    private String llmRationale;

    @Column(columnDefinition = "TEXT")
    private String recommendedAction;

    /** JSON list of {model, priority} from the multi-LLM council; null in single-model mode. */
    @Column(columnDefinition = "TEXT")
    private String councilVotes;

    @CreationTimestamp
    @Column(updatable = false)
    private Instant createdAt;

    @Builder.Default
    @Column(nullable = false)
    private boolean isDeleted = false;
}
