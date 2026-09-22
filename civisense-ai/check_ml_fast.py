import pandas as pd
from sklearn.model_selection import train_test_split
from scoring_service import score_complaint

df = pd.read_csv('synthetic_complaints.csv')
_, test_df = train_test_split(df, test_size=0.2, random_state=42)

correct = 0
results = []
count = 0
for idx, row in test_df.iterrows():
    c = row.to_dict()
    gt = c['ground_truth_priority'].upper()
    ml_res = score_complaint(c)
    ml = ml_res['priority_label'].upper()
    
    if ml == gt:
        correct += 1
        
    if count < 20:
        results.append({'id': count+1, 'desc': c['description'], 'gt': gt, 'ml': ml})
    count += 1

print(f"ML Accuracy on unseen 20% test partition (N={len(test_df)}): {correct/len(test_df)*100:.2f}%")
print("First 20 ML predictions vs GT:")
for r in results:
    print(f"ID {r['id']} | GT: {r['gt']:<6} | ML: {r['ml']:<6} | Desc: {r['desc']}")
