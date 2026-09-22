import json
import os
import datetime

# --- Step 1: Human-Readable Feature Translation ---
# Maps raw model features to officer-friendly UI labels.
FEATURE_LABELS = {
    "category_POTHOLE": "Pothole reported",
    "category_WATER_LEAK": "Water leak reported",
    "category_GARBAGE": "Garbage issue reported",
    "category_STREETLIGHT": "Streetlight issue reported",
    "category_OTHER": "Other infrastructure issue reported",
    "ward_population_density": "High population density",
    "ward_vulnerability_score": "High vulnerability score",
    "ward_school_count": "Near school zone",
    "ward_hospital_count": "Near hospital zone",
    "repeat_count": "Repeated complaints this month",
    "days_since_reported": "Days since first reported"
}

DISAGREEMENT_LOG_FILE = "disagreement_log.jsonl"
FALLBACK_LOG_FILE = "fallback_log.jsonl"
ABLATION_LOG_FILE = "ablation_log.jsonl"

def log_council_results(council_results: dict, final_consensus: dict):
    """
    Logs raw individual model outputs and the final consensus for ablation study.
    Tracks whether the council overrode the baseline (llama3.2).
    """
    baseline_priority = council_results.get("llama3.2", {}).get("priority", "UNKNOWN").upper()
    consensus_priority = final_consensus.get("priority", "UNKNOWN").upper()
    
    log_entry = {
        "timestamp": datetime.datetime.utcnow().isoformat(),
        "baseline_overridden": baseline_priority != consensus_priority and baseline_priority != "NEEDS_REVIEW",
        "final_consensus": final_consensus,
        "individual_models": council_results
    }
    try:
        with open(ABLATION_LOG_FILE, "a") as f:
            f.write(json.dumps(log_entry) + "\n")
    except Exception as e:
        print(f"Error writing to ablation log: {e}")

def log_fallback(reason: str):
    """
    Logs instances where the pipeline fails or defers to a human (fallback rate).
    """
    log_entry = {
        "timestamp": datetime.datetime.utcnow().isoformat(),
        "event_type": "fallback_triggered",
        "reason": reason
    }
    try:
        with open(FALLBACK_LOG_FILE, "a") as f:
            f.write(json.dumps(log_entry) + "\n")
    except Exception as e:
        print(f"Error writing to fallback log: {e}")

# --- Step 2: Consistency Check ---
def validate_consistency(ml_priority: str, llm_priority: str, complaint_id: str = "unknown") -> str | None:
    """
    Flags cases where the ML model's priority_label and the LLM's priority disagree by more than one level.
    Logs disagreements to disagreement_log.jsonl.
    """
    ml_priority = (ml_priority or "").upper()
    llm_priority = (llm_priority or "").upper()

    # Define a rough scale to measure divergence
    priority_scale = {"LOW": 1, "MEDIUM": 2, "HIGH": 3}
    
    # We do not evaluate "NEEDS_REVIEW" as a disagreement (handled by fallback log)
    if ml_priority not in priority_scale or llm_priority not in priority_scale:
        return None

    diff = abs(priority_scale[ml_priority] - priority_scale[llm_priority])
    
    # Disagreement of > 1 level (i.e. LOW vs HIGH)
    if diff > 1:
        log_entry = {
            "timestamp": datetime.datetime.utcnow().isoformat(),
            "complaint_id": complaint_id,
            "ml_priority": ml_priority,
            "llm_priority": llm_priority,
            "divergence": diff
        }
        try:
            with open(DISAGREEMENT_LOG_FILE, "a") as f:
                f.write(json.dumps(log_entry) + "\n")
        except Exception as e:
            print(f"Error writing to disagreement log: {e}")
            
        return "ML model and AI reasoning disagree — recommend manual review."
    
    return None

# --- Step 3: Assembly Function ---
def build_explanation_card(ml_result: dict, rag_context: dict, llm_result: dict, fallback_reason: str = None) -> dict:
    """
    Produces the final schema perfectly matching Module 05's ScoreResponse.
    """
    # Extract and Map SHAP Features (Do this before returning fallback so we don't lose it)
    raw_shap = (ml_result.get("shap_features", {}).get("top_features", []) if ml_result else [])
    shap_features = []
    for item in raw_shap:
        raw_feature_name = item.get("feature", "")
        # Get readable label, fallback to raw name if missing
        readable_label = FEATURE_LABELS.get(raw_feature_name, raw_feature_name.replace("_", " ").capitalize())
        shap_features.append({
            "feature": readable_label,
            "value": item.get("value", 0.0),
            "shap_contribution": item.get("shap_contribution", 0.0)
        })

    # 1. Handle Fallback States explicitly
    llm_priority = llm_result.get("priority", "UNKNOWN").upper()
    if llm_priority == "NEEDS_REVIEW" or fallback_reason:
        log_fallback(fallback_reason or llm_result.get("rationale", "Unknown fallback"))
        return {
            "impact_score": ml_result.get("impact_score", 0) if ml_result else 0,
            "priority_label": "NEEDS_REVIEW",
            "shap_features": shap_features,
            "llm_rationale": llm_result.get("rationale", "Automated pipeline deferred."),
            "recommended_action": llm_result.get("recommended_action", "Manual review required."),
            "policy_citations": [],
            "confidence_note": fallback_reason or "The AI pipeline could not confidently score this complaint."
        }



    # 3. Extract Policy Citations from RAG Context
    policy_citations = []
    for policy_text in rag_context.get("relevant_policies", []):
        first_line = policy_text.split('\n')[0]
        if first_line.startswith("Title: "):
            policy_citations.append(first_line.replace("Title: ", "").strip())
    # Ensure uniqueness
    policy_citations = list(set(policy_citations))

    # 4. Consistency Check
    ml_priority = ml_result.get("priority_label", "UNKNOWN").upper()
    confidence_note = validate_consistency(ml_priority, llm_priority)

    # 5. Assemble final dict
    return {
        "impact_score": ml_result.get("impact_score", 0),
        "priority_label": llm_priority,
        "shap_features": shap_features,
        "llm_rationale": llm_result.get("rationale", ""),
        "recommended_action": llm_result.get("recommended_action", ""),
        "policy_citations": policy_citations,
        "confidence_note": confidence_note
    }
