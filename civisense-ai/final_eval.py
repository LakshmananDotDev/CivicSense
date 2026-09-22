import json
import time
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score, f1_score
from llm_orchestrator_blind import call_llm, build_prompt
from scoring_service import score_complaint
from rag_pipeline import retrieve_context
from collections import Counter
import sys

sys.stdout.reconfigure(line_buffering=True)

def extract_priority(res):
    if isinstance(res, dict):
        return res.get('priority', 'UNKNOWN').upper()
    return 'UNKNOWN'

def main():
    print('Starting final eval...')
    df = pd.read_csv('synthetic_complaints.csv')
    _, test_df = train_test_split(df, test_size=0.2, random_state=42)

    # 1. Evaluate on full 160 (F1, Agreement, Latency, Errors)
    results_160 = []
    single_latencies = []
    council_latencies = []
    errors = {'llama3.1': 0, 'mistral': 0, 'gemma2:9b': 0}

    count = 0
    for idx, row in test_df.iterrows():
        count += 1
        print(f'160-Set: Processing {count}/160...')
        c = row.to_dict()
        gt = c['ground_truth_priority'].upper()
        ml_res = score_complaint(c)
        ml_p = ml_res['priority_label'].upper()
        rag_ctx = retrieve_context(c)
        prompt = build_prompt(c, ml_res, rag_ctx)

        t0 = time.time()
        s_res = call_llm(prompt, model_name='llama3.1')
        single_latencies.append(time.time() - t0)
        s_p = extract_priority(s_res)
        if s_p not in ['LOW', 'MEDIUM', 'HIGH']: 
            s_p = 'NEEDS_REVIEW'
            errors['llama3.1'] += 1

        t1 = time.time()
        c_preds = {}
        for m in ['llama3.1', 'mistral', 'gemma2:9b']:
            res = call_llm(prompt, model_name=m)
            p = extract_priority(res)
            if p not in ['LOW', 'MEDIUM', 'HIGH']:
                p = 'NEEDS_REVIEW'
                errors[m] += 1
            c_preds[m] = p
        council_latencies.append(time.time() - t1)

        valid_p = [p for p in c_preds.values() if p in ['LOW','MEDIUM','HIGH']]
        pc = Counter(valid_p)
        c_p = 'NEEDS_REVIEW'
        if pc and pc.most_common(1)[0][1] >= 2: c_p = pc.most_common(1)[0][0]

        results_160.append({'id': count, 'desc': c['description'], 'gt': gt, 'ml': ml_p, 'single': s_p, 'council_preds': c_preds, 'council': c_p, 'rag_context': rag_ctx})

        if count % 10 == 0:
            with open('final_eval_160.json', 'w') as f:
                json.dump({'results': results_160, 'single_latencies': single_latencies, 'council_latencies': council_latencies, 'errors': errors}, f, indent=2)

    # 2. Evaluate Ablation on 30
    results_30 = []
    count = 0
    for idx, row in test_df.head(30).iterrows():
        count += 1
        print(f'30-Set: Processing {count}/30...')
        c = row.to_dict()
        ml_res = score_complaint(c)
        prompt_norag = build_prompt(c, ml_res, '')
        c_preds_norag = {}
        raw_outputs_norag = {}
        for m in ['llama3.1', 'mistral', 'gemma2:9b']:
            res = call_llm(prompt_norag, model_name=m)
            raw_outputs_norag[m] = res
            p = extract_priority(res)
            c_preds_norag[m] = p if p in ['LOW','MEDIUM','HIGH'] else 'NEEDS_REVIEW'
        pc = Counter([p for p in c_preds_norag.values() if p in ['LOW','MEDIUM','HIGH']])
        c_p_norag = pc.most_common(1)[0][0] if pc and pc.most_common(1)[0][1] >= 2 else 'NEEDS_REVIEW'
        results_30.append({'id': count, 'c_preds_norag': c_preds_norag, 'c_p_norag': c_p_norag, 'raw_outputs_norag': raw_outputs_norag})

        with open('final_eval_30.json', 'w') as f:
            json.dump(results_30, f, indent=2)
    print('All Done!')

if __name__ == '__main__':
    main()
