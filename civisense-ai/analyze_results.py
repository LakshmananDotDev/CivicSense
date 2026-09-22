import json
import pandas as pd
from sklearn.metrics import accuracy_score

def analyze_results():
    try:
        with open('prompt2_results_corrected.json', 'r') as f:
            results = json.load(f)
    except FileNotFoundError:
        print("Error: prompt2_results_corrected.json not found.")
        return

    # To calculate accuracy, we need the true labels. They are in synthetic_complaints.csv
    # but the script saved the results. Wait, did the script save the true priority in the results?
    # Let's inspect the first element of prompt2_results_corrected.json
    
    if len(results) == 0:
        print("Results file is empty.")
        return
        
    print(f"First result structure: {json.dumps(results[0], indent=2)}")
    
if __name__ == "__main__":
    analyze_results()
