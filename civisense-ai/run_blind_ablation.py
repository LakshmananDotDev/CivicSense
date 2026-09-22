import json
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score
from llm_orchestrator_blind import call_llm, build_prompt
from scoring_service import score_complaint
from rag_pipeline import retrieve_context
from collections import Counter
import sys

sys.stdout.reconfigure(line_buffering=True)

def main():
    df = pd.read_csv('synthetic_complaints.csv')
    _, test_df = train_test_split(df, test_size=0.2, random_state=42)
    test_df = test_df.head(30)

    results = []

    count = 0
    for idx, row in test_df.iterrows():
        count += 1
        print(f'Processing ablation complaint {count}/30...')
        complaint = row.to_dict()
        gt = complaint['ground_truth_priority'].upper()

        ml_res = score_complaint(complaint)
        rag_context = retrieve_context(complaint)

        prompt_rag = build_prompt(complaint, ml_res, rag_context)
        res_rag_single = call_llm(prompt_rag, model_name='llama3.1').get('priority', 'UNKNOWN').upper()
        priorities = [call_llm(prompt_rag, model_name=m).get('priority', 'UNKNOWN').upper() for m in ['llama3.1', 'mistral', 'gemma2:9b']]
        pc = Counter([p for p in priorities if p in ['LOW', 'MEDIUM', 'HIGH']])
        res_rag_multi = pc.most_common(1)[0][0] if pc and pc.most_common(1)[0][1] >= 2 else 'NEEDS_REVIEW'

        prompt_norag = build_prompt(complaint, ml_res, '')
        res_norag_single = call_llm(prompt_norag, model_name='llama3.1').get('priority', 'UNKNOWN').upper()
        priorities_norag = [call_llm(prompt_norag, model_name=m).get('priority', 'UNKNOWN').upper() for m in ['llama3.1', 'mistral', 'gemma2:9b']]
        pc_norag = Counter([p for p in priorities_norag if p in ['LOW', 'MEDIUM', 'HIGH']])
        res_norag_multi = pc_norag.most_common(1)[0][0] if pc_norag and pc_norag.most_common(1)[0][1] >= 2 else 'NEEDS_REVIEW'

        results.append({
            'id': count,
            'gt': gt,
            'rag_single': res_rag_single if res_rag_single in ['LOW', 'MEDIUM', 'HIGH'] else 'NEEDS_REVIEW',
            'rag_multi': res_rag_multi,
            'norag_single': res_norag_single if res_norag_single in ['LOW', 'MEDIUM', 'HIGH'] else 'NEEDS_REVIEW',
            'norag_multi': res_norag_multi
        })

        with open('blind_ablation_results.json', 'w') as f:
            json.dump(results, f, indent=2)
    print('Done ablation!')

if __name__ == '__main__':
    main()
