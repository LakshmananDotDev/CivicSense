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
    df = pd.read_csv('synthetic_complaints.csv')
    _, test_df = train_test_split(df, test_size=0.2, random_state=42)

    results_30 = []
    count = 0
    for idx, row in test_df.head(30).iterrows():
        count += 1
        print(f'30-Set: Processing {count}/30...')
        c = row.to_dict()
        ml_res = score_complaint(c)
        prompt_norag = build_prompt(c, ml_res, {'relevant_policies': [], 'similar_past_complaints': []})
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
