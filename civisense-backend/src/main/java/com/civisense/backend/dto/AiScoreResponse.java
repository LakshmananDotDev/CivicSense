package com.civisense.backend.dto;

import java.util.List;

public record AiScoreResponse(
    Double impact_score,
    String priority_label,
    List<ShapFeatureDto> shap_features,
    String llm_rationale,
    String recommended_action,
    List<String> policy_citations,
    String confidence_note,
    Double estimated_crew_hours,
    String resources_needed,
    List<CouncilVoteDto> council_votes
) {
    public record CouncilVoteDto(String model, String priority) {}

    public record ShapFeatureDto(
        String feature,
        Double value,
        Double shap_contribution
    ) {}
}
