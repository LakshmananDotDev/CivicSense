import json
import pandas as pd
from llm_orchestrator import call_llm, build_prompt
from scoring_service import score_complaint
from rag_pipeline import retrieve_context
from collections import Counter

df = pd.read_csv('synthetic_complaints.csv')
test_df = df.sample(n=60, random_state=42)

wrong_examples = []

print("Searching for complaints the council got wrong...")

for idx, row in test_df.iterrows():
    if len(wrong_examples) >= 10:
        break
        
    complaint = row.to_dict()
    gt = complaint['ground_truth_priority'].upper()

    ml_res = score_complaint(complaint)
    rag_context = retrieve_context(complaint)
    prompt = build_prompt(complaint, ml_res, rag_context)

    council_results = {}
    priorities = []
    
    for m in ['llama3.2', 'phi3:mini', 'qwen2.5:3b']:
        res = call_llm(prompt, model_name=m)
        p = res.get('priority', 'UNKNOWN').upper()
        council_results[m] = p
        if p in ['LOW', 'MEDIUM', 'HIGH']:
            priorities.append(p)
            
    pc = Counter(priorities)
    multi_p = 'NEEDS_REVIEW'
    if pc and pc.most_common(1)[0][1] >= 2:
        multi_p = pc.most_common(1)[0][0]
        
    if multi_p != gt and multi_p != 'NEEDS_REVIEW':
        wrong_examples.append({
            'description': complaint['description'][:100] + '...',
            'ground_truth': gt,
            'llama3.2': council_results['llama3.2'],
            'phi3:mini': council_results['phi3:mini'],
            'qwen2.5:3b': council_results['qwen2.5:3b'],
            'council_majority': multi_p
        })
        print(f"Found wrong case {len(wrong_examples)}: GT={gt}, Council={multi_p}")

with open('council_debug.json', 'w') as f:
    json.dump(wrong_examples, f, indent=2)
print("Saved to council_debug.json")
