import re
import joblib
import shap
import pandas as pd
import numpy as np
from train_model import extract_features

# Load model bundle at module import
model_path = "models/impact_scorer.pkl"
try:
    bundle = joblib.load(model_path)
    model = bundle["model"]
    feature_names = bundle["feature_names"]
    
    # Initialize SHAP TreeExplainer
    # TreeExplainer is fast and exact for Random Forest
    explainer = shap.TreeExplainer(model)
except FileNotFoundError:
    print(f"Warning: {model_path} not found. Run train_model.py first.")
    model = None
    feature_names = None
    explainer = None

def _preprocess_input(raw_features: dict) -> pd.DataFrame:
    """Convert flat dict to a DataFrame with engineered features matching training."""
    df = pd.DataFrame([raw_features])
    processed_df = extract_features(df)
    
    # Ensure all required features are present and in the exact order
    for col in feature_names:
        if col not in processed_df.columns:
            processed_df[col] = 0
            
    return processed_df[feature_names]

def explain_prediction(processed_df: pd.DataFrame, predicted_class_idx: int) -> dict:
    """
    Generate SHAP explanation and return top 3 contributing features.
    """
    if not explainer:
        return {"top_features": []}
        
    # Calculate SHAP values
    shap_values = explainer.shap_values(processed_df)
    
    # For RandomForestClassifier, shap_values is a list of arrays (one per class)
    # or an array of shape (n_samples, n_features, n_classes) depending on SHAP version.
    # In newer SHAP versions (>=0.40), it's often a single array with shape (1, n_features, n_classes)
    
    try:
        if isinstance(shap_values, list):
            # SHAP < 0.40 or specific tree explainer modes
            class_shap_values = shap_values[predicted_class_idx][0]
        elif len(shap_values.shape) == 3:
            # SHAP >= 0.40 shape (n_samples, n_features, n_classes)
            class_shap_values = shap_values[0, :, predicted_class_idx]
        else:
             # Fallback if binary classification or specific Explainer output
             class_shap_values = shap_values[0]
    except Exception:
        # Fallback to absolute values if structure is unexpected
        class_shap_values = np.abs(shap_values[0]) if isinstance(shap_values, np.ndarray) else np.zeros(len(feature_names))

    # Pair features with their SHAP contribution
    feature_contributions = []
    row_values = processed_df.iloc[0].to_dict()
    
    for i, feature in enumerate(feature_names):
        contribution = float(class_shap_values[i])
        # Only care about positive contributions pushing towards this class
        # AND only show features that are actually present (> 0) to avoid confusing users
        if contribution > 0 and row_values[feature] > 0:
            feature_contributions.append({
                "feature": feature,
                "value": row_values[feature],
                "shap_contribution": round(contribution, 4)
            })
            
    # Sort by highest contribution and take top 3
    feature_contributions.sort(key=lambda x: x["shap_contribution"], reverse=True)
    top_3 = feature_contributions[:3]
    
    return {"top_features": top_3}

# --- Life-safety hazard rule ---
# The Random Forest only sees a 6-word urgency flag, so it scores an escaped tiger
# as LOW unless the text happens to say "school". Immediate danger to people is
# caught here by a transparent rule that sits on top of the ML score.
HAZARD_PATTERNS = {
    "Dangerous animal": r"\b(tiger|leopard|lion|elephant|bear|crocodile|snake|cobra|python|wild boar|rabid|dog bite|bitten)s?\b",
    "Fire or explosion": r"\b(fire|on fire|burning|blaze|smoke|explosion|exploded|blast)\b",
    "Gas or chemical leak": r"\b(gas leak|leaking gas|smell of gas|chemical leak|toxic)\b",
    "Electrical hazard": r"\b(live wire|exposed wire|hanging wire|electrocut\w*|electric shock|sparking|sparks|short circuit)\b",
    "Structural collapse": r"\b(collaps\w*|caved in|cave-in|about to fall|falling down|fallen tree|tree fell|uprooted)\b",
    "Open pit or manhole": r"\b(open manhole|uncovered manhole|manhole (is )?open|open drain pit|sinkhole)\b",
    "Drowning or flooding risk": r"\b(drown\w*|waist[- ]deep|flash flood|submerged)\b",
    "People hurt": r"\b(injur\w*|bleeding|unconscious|dead body|died|death|fatal)\b",
    # Added by the backend when the citizen ticks "someone could be hurt right now".
    "Citizen reports immediate danger": r"\bimmediate danger to people\b",
}
HAZARD_MIN_SCORE = 90


def detect_hazards(description: str) -> list[str]:
    """Return the names of life-safety hazards mentioned in the complaint text."""
    text = (description or "").lower()
    return [name for name, pattern in HAZARD_PATTERNS.items() if re.search(pattern, text)]


def score_complaint(features: dict) -> dict:
    """
    Main entry point for Module 05 to call.
    Receives raw features, runs ML scoring and SHAP explainability.
    """
    if not model:
        raise RuntimeError("Model not loaded.")
        
    processed_df = _preprocess_input(features)
    
    # Get probabilities
    probas = model.predict_proba(processed_df)[0]
    classes = model.classes_.tolist()
    
    # Get the predicted label
    predicted_class_idx = int(np.argmax(probas))
    priority_label = classes[predicted_class_idx]
    
    # Calculate impact_score (0-100) based on HIGH probability
    # If "HIGH" is in classes, use its probability; else scale highest probability
    if "HIGH" in classes:
        high_idx = classes.index("HIGH")
        impact_score = int(probas[high_idx] * 100)
    else:
        impact_score = int(probas[predicted_class_idx] * 100)
        
    # Get SHAP explanation
    shap_explanation = explain_prediction(processed_df, predicted_class_idx)

    ml_priority_label, ml_impact_score = priority_label, impact_score
    hazards = detect_hazards(features.get("description", ""))
    if hazards:
        priority_label = "HIGH"
        impact_score = max(impact_score, HAZARD_MIN_SCORE)
        # Shown first in the explanation chart. Its bar is the score the rule added,
        # on the same 0-1 scale as the HIGH probability, not a SHAP value.
        shap_explanation["top_features"].insert(0, {
            "feature": "life_safety_hazard",
            "value": 1.0,
            "shap_contribution": round((impact_score - ml_impact_score) / 100, 4),
        })
        shap_explanation["top_features"] = shap_explanation["top_features"][:3]

    return {
        "impact_score": impact_score,
        "priority_label": priority_label,
        "shap_features": shap_explanation,
        "ml_priority_label": ml_priority_label,
        "ml_impact_score": ml_impact_score,
        "hazards": hazards,
    }

# Quick test execution
if __name__ == "__main__":
    test_feature = {
        "category": "POTHOLE",
        "description": "Periya pothole irukku, accident aagurathu munnadi fix pannunga.",
        "ward_name": "Anna Nagar",
        "ward_population_density": 15000.0,
        "ward_vulnerability_score": 0.3,
        "ward_school_count": 45,
        "ward_hospital_count": 12,
        "repeat_count": 5,
        "days_since_reported": 10
    }
    
    result = score_complaint(test_feature)
    import json
    print(json.dumps(result, indent=2))
