import pandas as pd
import numpy as np
import random

# Seed for reproducibility
np.random.seed(42)
random.seed(42)

# Ward Definitions (mirrored from Module 01 DB Seeder)
WARDS = [
    {
        "ward_name": "Anna Nagar",
        "ward_population_density": 15000.0,
        "ward_vulnerability_score": 0.3,
        "ward_school_count": 45,
        "ward_hospital_count": 12
    },
    {
        "ward_name": "T Nagar",
        "ward_population_density": 22000.0,
        "ward_vulnerability_score": 0.4,
        "ward_school_count": 30,
        "ward_hospital_count": 18
    },
    {
        "ward_name": "Velachery",
        "ward_population_density": 18000.0,
        "ward_vulnerability_score": 0.6,
        "ward_school_count": 25,
        "ward_hospital_count": 8
    },
    {
        "ward_name": "Adyar",
        "ward_population_density": 12000.0,
        "ward_vulnerability_score": 0.2,
        "ward_school_count": 35,
        "ward_hospital_count": 15
    },
    {
        "ward_name": "Guindy",
        "ward_population_density": 10000.0,
        "ward_vulnerability_score": 0.3,
        "ward_school_count": 20,
        "ward_hospital_count": 10
    }
]

CATEGORIES = ["POTHOLE", "GARBAGE", "WATER_LEAKAGE", "STREETLIGHT", "OTHER"]
CATEGORY_WEIGHTS = [0.35, 0.30, 0.15, 0.15, 0.05] # Potholes & Garbage most common

URGENT_KEYWORDS = ["accident", "children", "school", "hospital", "flooding", "injury"]

# Tanglish and English realistic descriptions
DESCRIPTIONS = {
    "POTHOLE": [
        "Huge pothole in the middle of the road, very dangerous.",
        "Full road damage ayiduchu, vandi otta mudiyala.",
        "Periya pothole irukku, accident aagurathu munnadi fix pannunga.",
        "Multiple potholes near the school zone, children are tripping.",
        "Road is completely broken after the rains."
    ],
    "GARBAGE": [
        "Garbage not collected for 3 days, very bad smell.",
        "School pakkathula garbage adigama irukku, please clear it.",
        "Hospital munnadi kuppai kedaikku, health hazard.",
        "Waste bins are overflowing onto the street.",
        "Kuppai thotti full ayiduchu, mosquitoes jasthi."
    ],
    "WATER_LEAKAGE": [
        "Water pipe udanju thanni fulla waste aagudhu.",
        "Severe water leakage causing flooding on the main road.",
        "Drinking water is leaking from the main valve.",
        "Mazhai thanni thengi flooding ayiduchu, no drainage.",
        "Pipe broken, water entering nearby houses."
    ],
    "STREETLIGHT": [
        "Streetlight eriyala, romba dark ah irukku.",
        "Complete blackout in this street for two days.",
        "Street lights are flickering, causing visibility issues.",
        "No lights near the junction, prone to injury.",
        "Light pole fell down."
    ],
    "OTHER": [
        "Stray dog menace in this area.",
        "Illegal parking blocking the footpath.",
        "Tree branches touching electrical wires.",
        "Noise pollution from nearby construction.",
        "Public toilet is very unhygienic."
    ]
}

def generate_description(category):
    return random.choice(DESCRIPTIONS[category])

def check_urgent_keywords(text):
    text_lower = text.lower()
    return any(keyword in text_lower for keyword in URGENT_KEYWORDS)

def assign_priority(row):
    """
    Explicit, defensible domain rules for assigning ground-truth priority.
    These rules will be documented in the paper to justify the ML model's learning baseline.
    """
    has_urgent = check_urgent_keywords(row['description'])
    
    # RULE 1: Immediate life/safety hazard (keyword matches like accident, flooding, hospital)
    if has_urgent:
        return "HIGH"
        
    # RULE 2: Chronic, heavily repeated issues in vulnerable areas (e.g., Velachery floods)
    if row['ward_vulnerability_score'] >= 0.4 and row['repeat_count'] >= 5 and row['days_since_reported'] >= 7:
        return "HIGH"
        
    # RULE 3: Major infrastructure degradation ignored for too long
    if row['category'] in ['POTHOLE', 'WATER_LEAKAGE'] and row['days_since_reported'] > 14:
        return "HIGH"
        
    # RULE 4: Escalating issues that need attention soon
    if row['repeat_count'] >= 3 or row['days_since_reported'] >= 7:
        return "MEDIUM"
        
    # RULE 5: High density area hygiene issues
    if row['category'] == 'GARBAGE' and row['ward_population_density'] >= 15000:
        return "MEDIUM"
        
    # DEFAULT: Low priority for newly reported, non-urgent issues in standard areas
    return "LOW"

def generate_dataset(num_records=800):
    data = []
    for _ in range(num_records):
        ward = random.choice(WARDS)
        category = np.random.choice(CATEGORIES, p=CATEGORY_WEIGHTS)
        description = generate_description(category)
        
        # Exponential distribution for days and repeat counts (most are small, few are large)
        days_since = int(np.random.exponential(scale=5))
        days_since = min(max(days_since, 0), 30) # cap at 30 days
        
        repeat_count = int(np.random.exponential(scale=2))
        repeat_count = min(max(repeat_count, 0), 15) # cap at 15 repeats
        
        record = {
            "category": category,
            "description": description,
            "ward_name": ward["ward_name"],
            "ward_population_density": ward["ward_population_density"],
            "ward_vulnerability_score": ward["ward_vulnerability_score"],
            "ward_school_count": ward["ward_school_count"],
            "ward_hospital_count": ward["ward_hospital_count"],
            "repeat_count": repeat_count,
            "days_since_reported": days_since
        }
        
        # Apply ground truth rules
        record["ground_truth_priority"] = assign_priority(record)
        data.append(record)
        
    df = pd.DataFrame(data)
    
    # Save to CSV
    output_path = "synthetic_complaints.csv"
    df.to_csv(output_path, index=False)
    print(f"Generated {num_records} records and saved to {output_path}")
    
    # Print class distribution for review
    print("\nClass Distribution:")
    distribution = df["ground_truth_priority"].value_counts(normalize=True) * 100
    print(distribution)
    
    return df

if __name__ == "__main__":
    generate_dataset()
