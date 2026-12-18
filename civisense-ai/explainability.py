import json
import os
import datetime

# --- Step 1: Human-Readable Feature Translation ---
# Maps raw model features to officer-friendly UI labels.
FEATURE_LABELS = {
    "life_safety_hazard": "Life-safety hazard in report",
    "has_urgent_keyword": "Mentions school/children/hospital/accident",
    "category_pothole": "Pothole reported",
    "category_water_leakage": "Water leak reported",
    "category_garbage": "Garbage issue reported",
    "category_streetlight": "Streetlight issue reported",
    "category_other": "Other issue reported",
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
    # Baseline = the first council member (the main single-mode model).
    first = next(iter(council_results.values()), {}) if council_results else {}
    baseline_priority = str(first.get("priority", "UNKNOWN")).upper()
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
SCORE_BANDS = {"HIGH": (70, 100), "MEDIUM": (40, 69), "LOW": (0, 39)}


def crew_estimate(llm_result):
    """AI's estimate of field-crew hours (clamped to 0.5-8) and resources, or (None, None)."""
    hours = llm_result.get("estimated_crew_hours")
    try:
        hours = round(min(8.0, max(0.5, float(hours))) * 2) / 2
    except (TypeError, ValueError):
        hours = None
    resources = llm_result.get("resources_needed")
    if isinstance(resources, list):
        resources = ", ".join(str(r) for r in resources)
    resources = str(resources).strip()[:200] if resources else None
    return hours, resources


def banded_score(ml_score, final_priority: str) -> float:
    """
    Keeps the 0-100 score consistent with the final priority, so officers never see
    "HIGH, 9/100". The ML score still orders complaints within the same band.
    """
    band = SCORE_BANDS.get(str(final_priority).upper())
    try:
        s = max(0.0, min(100.0, float(ml_score or 0)))
    except (TypeError, ValueError):
        s = 0.0
    if not band:
        return round(s, 1)
    lo, hi = band
    return int(round(lo + s / 100 * (hi - lo)))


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
            "confidence_note": fallback_reason or "The AI pipeline could not confidently score this complaint.",
            "estimated_crew_hours": crew_estimate(llm_result)[0],
            "resources_needed": crew_estimate(llm_result)[1],
            "council_votes": llm_result.get("council_votes"),
        }



    # 2. A detected life-safety hazard is never ranked below HIGH, whatever the LLM said.
    if ml_result.get("hazards") and llm_priority in ("LOW", "MEDIUM"):
        llm_priority = "HIGH"

    # 3. Policy citations: only policies that were retrieved AND that the LLM says it used.
    retrieved_titles = []
    for policy_text in rag_context.get("relevant_policies", []):
        first_line = policy_text.split('\n')[0]
        if first_line.startswith("Title: "):
            title = first_line.replace("Title: ", "").strip()
            if title not in retrieved_titles:
                retrieved_titles.append(title)
    cited = llm_result.get("cited_policies")
    if isinstance(cited, list):
        cited_lower = {str(c).strip().lower() for c in cited}
        policy_citations = [t for t in retrieved_titles if t.lower() in cited_lower]
    else:
        # Council mode and older prompts don't return citations; retrieval is already filtered.
        policy_citations = retrieved_titles

    # 4. Consistency Check
    ml_priority = ml_result.get("priority_label", "UNKNOWN").upper()
    confidence_note = validate_consistency(ml_priority, llm_priority)
    if ml_result.get("hazards") and not confidence_note:
        confidence_note = "Life-safety hazard detected (" + ", ".join(ml_result["hazards"]) + "): raised to high priority."

    # Council split / abstentions are worth telling the officer about.
    if llm_result.get("council_note"):
        confidence_note = (confidence_note + " " if confidence_note else "") + llm_result["council_note"]

    # 5. Assemble final dict
    return {
        "impact_score": banded_score(ml_result.get("impact_score", 0), llm_priority),
        "priority_label": llm_priority,
        "shap_features": shap_features,
        "llm_rationale": llm_result.get("rationale", ""),
        "recommended_action": llm_result.get("recommended_action", ""),
        "policy_citations": policy_citations,
        "confidence_note": confidence_note,
        "estimated_crew_hours": crew_estimate(llm_result)[0],
        "resources_needed": crew_estimate(llm_result)[1],
        "council_votes": llm_result.get("council_votes"),
    }
