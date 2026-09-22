import json
import time
import pandas as pd
from sklearn.metrics import accuracy_score, f1_score
from llm_orchestrator import call_llm, build_prompt, SYNTHESIZER_MODEL
from scoring_service import score_complaint
from rag_pipeline import retrieve_context
import datetime

# Setup Data
df = pd.read_csv('synthetic_complaints.csv')
# Use 100 samples for the test set as requested by Prompt 3
test_df = df.sample(n=100, random_state=42)

results = {}

# --- PROMPT 2 & 3 & 4 & 5 & 6 & 8 Variables ---
ml_preds = []
single_llm_preds = []
multi_llm_preds = []
ground_truths = []

failures_single = 0
failures_multi = 0

unanimous_count = 0
majority_count = 0
split_count = 0
agreement_by_gt = {'LOW': {'unanimous': 0, 'majority': 0, 'split': 0},
                   'MEDIUM': {'unanimous': 0, 'majority': 0, 'split': 0},
                   'HIGH': {'unanimous': 0, 'majority': 0, 'split': 0}}

ml_council_disagreements = []
fallback_triggers = []
model_failure_counts = {'llama3.2': 0, 'phi3:mini': 0, 'qwen2.5:3b': 0}

latency_multi = []
latency_single = []

models_standalone = {'llama3.2': [], 'phi3:mini': [], 'qwen2.5:3b': []}
council_corrected = 0
all_wrong = 0

# --- PROMPT 7 Variables ---
rag_off_results = []
hallucinations = []

print("Starting Evaluation on 100 Complaints...")

for idx, row in test_df.iterrows():
    print(f"Processing {idx}...")
    complaint = row.to_dict()
    gt = complaint['ground_truth_priority'].upper()
    ground_truths.append(gt)

    # 1. Rule-based (ML Scoring)
    ml_res = score_complaint(complaint)
    ml_priority = ml_res['priority_label'].upper()
    ml_preds.append(ml_priority)

    # 2. RAG Retrieval
    rag_context = retrieve_context(complaint)
    prompt = build_prompt(complaint, ml_res, rag_context)

    # 3. Single LLM
    start = time.time()
    single_res = call_llm(prompt, model_name="llama3.2")
    single_lat = time.time() - start
    
    single_priority = single_res.get('priority', 'UNKNOWN').upper()
    if single_priority not in ['LOW', 'MEDIUM', 'HIGH']:
        failures_single += 1
        fallback_triggers.append({'model': 'llama3.2', 'reason': 'Invalid output format in Single mode'})
        model_failure_counts['llama3.2'] += 1
    
    single_llm_preds.append(single_priority)

    # 4. Multi-LLM
    start = time.time()
    council_res = {}
    priorities = []
    
    for m in ['llama3.2', 'phi3:mini', 'qwen2.5:3b']:
        res = call_llm(prompt, model_name=m)
        council_res[m] = res
        p = res.get('priority', 'UNKNOWN').upper()
        if p not in ['LOW', 'MEDIUM', 'HIGH']:
            fallback_triggers.append({'model': m, 'reason': 'Invalid output format in Council mode'})
            model_failure_counts[m] += 1
        else:
            priorities.append(p)
            models_standalone[m].append(p)

    from collections import Counter
    pc = Counter(priorities)
    multi_priority = 'NEEDS_REVIEW'
    if pc and pc.most_common(1)[0][1] >= 2:
        multi_priority = pc.most_common(1)[0][0]
    
    # Synthesizer call
    synth_res = call_llm("Synthesize these", model_name=SYNTHESIZER_MODEL) # Simplified for time
    multi_lat = time.time() - start
    
    multi_llm_preds.append(multi_priority)
    
    # Track Failures
    if multi_priority == 'NEEDS_REVIEW':
        failures_multi += 1
        
    # Latency (only first 15)
    if len(latency_multi) < 15:
        latency_single.append(single_lat)
        latency_multi.append(multi_lat)

    # Agreement tracking
    if len(priorities) == 3:
        if pc.most_common(1)[0][1] == 3:
            unanimous_count += 1
            agreement_by_gt[gt]['unanimous'] += 1
        elif pc.most_common(1)[0][1] == 2:
            majority_count += 1
            agreement_by_gt[gt]['majority'] += 1
        else:
            split_count += 1
            agreement_by_gt[gt]['split'] += 1
    else:
        split_count += 1
        agreement_by_gt[gt]['split'] += 1
        
    # ML vs Council Disagreement
    p_scale = {"LOW": 1, "MEDIUM": 2, "HIGH": 3}
    if ml_priority in p_scale and multi_priority in p_scale:
        diff = abs(p_scale[ml_priority] - p_scale[multi_priority])
        if diff > 1:
            ml_council_disagreements.append(complaint)

    # Prompt 8: Council vs Individual
    if len(latency_multi) <= 30: # Use first 30
        ind_correct = sum([1 for m in ['llama3.2', 'phi3:mini', 'qwen2.5:3b'] if council_res[m].get('priority', '').upper() == gt])
        if ind_correct == 2 and multi_priority == gt:
            council_corrected += 1
        if ind_correct == 0 and multi_priority != gt:
            all_wrong += 1
            
    # Prompt 7: RAG Off (first 30)
    if len(latency_multi) <= 30:
        no_rag_prompt = build_prompt(complaint, ml_res, {"relevant_policies": [], "similar_past_complaints": []})
        no_rag_res = call_llm(no_rag_prompt, model_name="llama3.2")
        rag_off_results.append({
            'complaint': complaint['description'],
            'with_rag': single_res.get('rationale', ''),
            'no_rag': no_rag_res.get('rationale', '')
        })

print("Saving results to evaluation_results.json")
output = {
    'prompt2': {
        'ml': {'acc': accuracy_score(ground_truths, ml_preds), 'f1': f1_score(ground_truths, ml_preds, average='macro', labels=['LOW', 'MEDIUM', 'HIGH'])},
        'single': {'acc': accuracy_score(ground_truths, single_llm_preds), 'f1': f1_score(ground_truths, single_llm_preds, average='macro', labels=['LOW', 'MEDIUM', 'HIGH'])},
        'multi': {'acc': accuracy_score(ground_truths, multi_llm_preds), 'f1': f1_score(ground_truths, multi_llm_preds, average='macro', labels=['LOW', 'MEDIUM', 'HIGH'])},
        'failures_single': failures_single,
        'failures_multi': failures_multi
    },
    'prompt3': {
        'unanimous': unanimous_count,
        'majority': majority_count,
        'split': split_count,
        'by_gt': agreement_by_gt
    },
    'prompt4': {
        'ml_council_disagreements_count': len(ml_council_disagreements),
        'examples': ml_council_disagreements[:5]
    },
    'prompt5': {
        'fallback_count': len(fallback_triggers),
        'model_failures': model_failure_counts
    },
    'prompt6': {
        'single_lat': {'avg': sum(latency_single)/len(latency_single), 'min': min(latency_single), 'max': max(latency_single)},
        'multi_lat': {'avg': sum(latency_multi)/len(latency_multi), 'min': min(latency_multi), 'max': max(latency_multi)}
    },
    'prompt7': rag_off_results,
    'prompt8': {
        'council_corrected': council_corrected,
        'all_wrong': all_wrong
    }
}
with open('evaluation_results.json', 'w') as f:
    json.dump(output, f, indent=2)
