import json
import time
import datetime
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score, f1_score
from llm_orchestrator_blind import call_llm, build_prompt
from scoring_service import score_complaint
from rag_pipeline import retrieve_context
from collections import Counter

import sys
sys.stdout.reconfigure(line_buffering=True)
def main():
    print(f"[{datetime.datetime.now()}] Starting Evaluation for Prompt 3 (Blind Variant - No ML Label)")
    
    # EXACT CODE FOR SPLIT
    df = pd.read_csv('synthetic_complaints.csv')
    
    # 1. We mimic the EXACT split used during training (train_model.py)
    # 2. We use ONLY the test_df (the 20% partition that the ML model was NEVER trained on)
    _, test_df = train_test_split(df, test_size=0.2, random_state=42)
    
    print(f"Test Set Size: {len(test_df)} complaints")

    ml_preds = []
    single_preds = []
    multi_preds = []
    ground_truths = []
    
    # For displaying the first 20 raw predictions
    raw_20_complaints = []

    count = 0
    for idx, row in test_df.iterrows():
        count += 1
        print(f"[{datetime.datetime.now()}] Processing complaint {count}/{len(test_df)}...")
        complaint = row.to_dict()
        gt = complaint['ground_truth_priority'].upper()
        ground_truths.append(gt)

        # 1. ML Scoring
        ml_res = score_complaint(complaint)
        ml_priority = ml_res['priority_label'].upper()
        ml_preds.append(ml_priority)

        # 2. RAG Context
        rag_context = retrieve_context(complaint)
        prompt = build_prompt(complaint, ml_res, rag_context)

        # 3. Single LLM Baseline (llama3.1)
        single_res = call_llm(prompt, model_name="llama3.1")
        single_p = single_res.get('priority', 'UNKNOWN').upper()
        if single_p not in ['LOW', 'MEDIUM', 'HIGH']:
            single_preds.append('NEEDS_REVIEW')
        else:
            single_preds.append(single_p)

        # 4. Multi-LLM Council (llama3.1, mistral, gemma2:9b)
        priorities = []
        for m in ['llama3.1', 'mistral', 'gemma2:9b']:
            res = call_llm(prompt, model_name=m)
            p = res.get('priority', 'UNKNOWN').upper()
            if p in ['LOW', 'MEDIUM', 'HIGH']:
                priorities.append(p)

        pc = Counter(priorities)
        multi_p = 'NEEDS_REVIEW'
        if pc and pc.most_common(1)[0][1] >= 2:
            multi_p = pc.most_common(1)[0][0]
        multi_preds.append(multi_p)

        if count <= 20:
            raw_20_complaints.append({
                'id': count,
                'desc': complaint['description'],
                'gt': gt,
                'ml': ml_priority,
                'single': single_p if single_p in ['LOW', 'MEDIUM', 'HIGH'] else 'NEEDS_REVIEW',
                'council': multi_p
            })

    results = {
        'timestamp': str(datetime.datetime.now()),
        'ml': {
            'acc': accuracy_score(ground_truths, ml_preds),
            'f1': f1_score(ground_truths, ml_preds, average='macro', labels=['LOW', 'MEDIUM', 'HIGH'])
        },
        'single_llama3_1': {
            'acc': accuracy_score([gt for gt, p in zip(ground_truths, single_preds) if p != 'NEEDS_REVIEW'], 
                                  [p for p in single_preds if p != 'NEEDS_REVIEW']) if len([p for p in single_preds if p != 'NEEDS_REVIEW']) > 0 else 0,
        },
        'multi_council': {
            'acc': accuracy_score([gt for gt, p in zip(ground_truths, multi_preds) if p != 'NEEDS_REVIEW'], 
                                  [p for p in multi_preds if p != 'NEEDS_REVIEW']) if len([p for p in multi_preds if p != 'NEEDS_REVIEW']) > 0 else 0,
        },
        'raw_20': raw_20_complaints
    }

    output_file = 'prompt3_results_blind.json'
    with open(output_file, 'w') as f:
        json.dump(results, f, indent=2)
    print(f"[{datetime.datetime.now()}] Done! Results saved to {output_file}")

if __name__ == "__main__":
    main()
