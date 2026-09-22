import json
from llm_orchestrator import orchestrate

def test_orchestrator():
    test_complaint = {
        "category": "POTHOLE",
        "ward_name": "Anna Nagar",
        "description": "Periya pothole in front of the primary school gate. Children are falling down.",
        "ward_vulnerability_score": 0.4,
        "ward_population_density": 12000,
        "ward_school_count": 25,
        "ward_hospital_count": 5,
        "repeat_count": 2,
        "days_since_reported": 1
    }

    print("Running orchestrator...")
    result = orchestrate(test_complaint)
    
    print("\n--- FINAL OUTPUT ---")
    print(json.dumps(result, indent=2))

if __name__ == "__main__":
    test_orchestrator()
