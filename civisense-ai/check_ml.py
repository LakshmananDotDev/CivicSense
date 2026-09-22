import pandas as pd
from scoring_service import score_complaint
import json

df = pd.read_csv('synthetic_complaints.csv')
test_df = df.sample(n=160, random_state=42)

count = 0
correct = 0
results = []
for idx, row in test_df.iterrows():
    c = row.to_dict()
    gt = c['ground_truth_priority'].upper()
    ml_res = score_complaint(c)
    ml_priority = ml_res['priority_label'].upper()
    
    if ml_priority == gt:
        correct += 1
    
    if count < 20:
        results.append({
            'ID': count + 1,
            'Description': c['description'],
            'ML_Score': ml_res['impact_score'],
            'ML_Priority': ml_priority,
            'Ground_Truth': gt
        })
    count += 1

print(f"Total Evaluated: {count}")
print(f"ML Correct: {correct}")
print(f"ML Accuracy: {correct / count * 100:.2f}%")
print("\n--- First 20 Samples ---")
for r in results:
    print(f"ID {r['ID']} | GT: {r['Ground_Truth']:<6} | ML: {r['ML_Priority']:<6} | Score: {r['ML_Score']} | Desc: {r['Description']}")
