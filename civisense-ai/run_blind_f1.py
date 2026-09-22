import json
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
    print(f'Starting F1 blind evaluation run...')
    df = pd.read_csv('synthetic_complaints.csv')
    _, test_df = train_test_split(df, test_size=0.2, random_state=42)

    ml_preds = []
    single_preds = []
    multi_preds = []
    ground_truths = []

    count = 0
    for idx, row in test_df.iterrows():
        count += 1
        print(f'Processing complaint {count}/{len(test_df)}...')
        complaint = row.to_dict()
        gt = complaint['ground_truth_priority'].upper()
        ground_truths.append(gt)

        ml_res = score_complaint(complaint)
        ml_priority = ml_res['priority_label'].upper()
        ml_preds.append(ml_priority)

        rag_context = retrieve_context(complaint)
        prompt = build_prompt(complaint, ml_res, rag_context)

        single_res = call_llm(prompt, model_name='llama3.1')
        single_p = single_res.get('priority', 'UNKNOWN').upper()
        if single_p not in ['LOW', 'MEDIUM', 'HIGH']: single_p = 'NEEDS_REVIEW'
        single_preds.append(single_p)

        priorities = []
        for m in ['llama3.1', 'mistral', 'gemma2:9b']:
            res = call_llm(prompt, model_name=m)
            p = res.get('priority', 'UNKNOWN').upper()
            if p in ['LOW', 'MEDIUM', 'HIGH']: priorities.append(p)

        pc = Counter(priorities)
        multi_p = 'NEEDS_REVIEW'
        if pc and pc.most_common(1)[0][1] >= 2:
            multi_p = pc.most_common(1)[0][0]
        multi_preds.append(multi_p)

        if count % 10 == 0:
            with open('blind_f1_progress.json', 'w') as f:
                json.dump({'gt': ground_truths, 'ml': ml_preds, 'single': single_preds, 'multi': multi_preds}, f)

    valid_single_idx = [i for i, p in enumerate(single_preds) if p != 'NEEDS_REVIEW']
    valid_multi_idx = [i for i, p in enumerate(multi_preds) if p != 'NEEDS_REVIEW']

    single_f1 = f1_score([ground_truths[i] for i in valid_single_idx], [single_preds[i] for i in valid_single_idx], average='macro', labels=['LOW', 'MEDIUM', 'HIGH']) if valid_single_idx else 0
    multi_f1 = f1_score([ground_truths[i] for i in valid_multi_idx], [multi_preds[i] for i in valid_multi_idx], average='macro', labels=['LOW', 'MEDIUM', 'HIGH']) if valid_multi_idx else 0

    results = {
        'ml_f1': f1_score(ground_truths, ml_preds, average='macro', labels=['LOW', 'MEDIUM', 'HIGH']),
        'single_f1': single_f1,
        'multi_f1': multi_f1
    }
    with open('blind_f1_results.json', 'w') as f:
        json.dump(results, f, indent=2)
    print('Done!')

if __name__ == '__main__':
    main()
