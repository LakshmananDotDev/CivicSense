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
    
    return {
        "impact_score": impact_score,
        "priority_label": priority_label,
        "shap_features": shap_explanation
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
