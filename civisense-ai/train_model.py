import pandas as pd
import numpy as np
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, f1_score
import joblib
import json

def extract_features(df):
    """
    Engineer features from the raw dataset.
    This logic will also be used in the inference pipeline.
    """
    # 1. Binary keyword flag
    urgent_keywords = ["accident", "children", "school", "hospital", "flooding", "injury"]
    df['has_urgent_keyword'] = df['description'].str.lower().apply(
        lambda text: 1 if any(k in text for k in urgent_keywords) else 0
    )
    
    # 2. One-hot encode category
    # Ensure all categories are present even if missing in a small sample
    categories = ["POTHOLE", "GARBAGE", "WATER_LEAKAGE", "STREETLIGHT", "OTHER"]
    for cat in categories:
        df[f'category_{cat.lower()}'] = (df['category'] == cat).astype(int)
        
    # Drop columns not used for training
    features_to_drop = ['category', 'description', 'ward_name']
    if 'ground_truth_priority' in df.columns:
        features_to_drop.append('ground_truth_priority')
        
    X = df.drop(columns=[col for col in features_to_drop if col in df.columns])
    return X

def train():
    print("Loading synthetic data...")
    df = pd.read_csv("synthetic_complaints.csv")
    
    # Extract features
    X = extract_features(df)
    y = df['ground_truth_priority']
    
    # Check class mapping for probabilities later
    # We want to ensure we know which index corresponds to "HIGH"
    classes = y.unique()
    print(f"Classes found: {classes}")
    
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)
    
    print(f"Training RandomForestClassifier on {len(X_train)} samples...")
    # I chose RandomForestClassifier because:
    # 1. SHAP TreeExplainer supports it natively and efficiently.
    # 2. Extracting impact_score by scaling the "HIGH" class probability (e.g. 0.85 -> 85)
    #    gives a very intuitive 0-100 metric for users while keeping the explainability
    #    tied directly to the categorical decision.
    rf_model = RandomForestClassifier(n_estimators=100, random_state=42, class_weight='balanced')
    rf_model.fit(X_train, y_train)
    
    # Evaluation
    y_pred = rf_model.predict(X_test)
    accuracy = accuracy_score(y_test, y_pred)
    macro_f1 = f1_score(y_test, y_pred, average='macro')
    
    print("\n--- Evaluation Results ---")
    print(f"Accuracy: {accuracy * 100:.2f}%")
    print(f"Macro F1-Score: {macro_f1 * 100:.2f}%")
    
    # Save the model
    # We also need to save the feature columns so the inference service aligns inputs correctly
    model_bundle = {
        "model": rf_model,
        "feature_names": X.columns.tolist()
    }
    
    model_path = "models/impact_scorer.pkl"
    joblib.dump(model_bundle, model_path)
    print(f"\nModel bundle saved to {model_path}")

if __name__ == "__main__":
    train()
