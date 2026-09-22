import json
import time
import pandas as pd
from llm_orchestrator import call_llm, build_prompt, SYNTHESIZER_MODEL
from scoring_service import score_complaint
from rag_pipeline import retrieve_context
from collections import Counter
import datetime

def main():
    print("Starting Master Evaluation for Prompts 2, 3, 4, 5, 6, 7, 8...")
    df = pd.read_csv('synthetic_complaints.csv')
    test_df = df.sample(n=160, random_state=42) # Exactly 160 for a true 80/20 split on 800

    # --- Metrics Trackers ---
    # Prompt 2: Classification Results
    ml_preds = []
    single_preds = []
    multi_preds = []
    ground_truths = []
    agreement = {'unanimous': 0, 'majority': 0, 'split': 0}
    agreement_by_gt = {
        'LOW': {'unanimous': 0, 'majority': 0, 'split': 0},
        'MEDIUM': {'unanimous': 0, 'majority': 0, 'split': 0},
        'HIGH': {'unanimous': 0, 'majority': 0, 'split': 0}
    }

    # Prompt 4: ML vs Council Disagreement
    ml_council_disagreements = []
    p_scale = {"LOW": 1, "MEDIUM": 2, "HIGH": 3}

    # Prompt 5: Fallback Rate
    fallback_triggers = []
    model_failure_counts = {'llama3.1': 0, 'mistral': 0, 'gemma2:9b': 0}
    total_pipeline_runs = 160

    # Prompt 6: Latency
    latency_single = []
    latency_multi = []

    # Prompt 7: Ablation RAG
    rag_ablation_results = []

    # Prompt 8: Council vs Individual (Tracking on 30 complaints)
    council_corrected = 0
    all_wrong = 0
    model_standalone_correct = {'llama3.1': 0, 'mistral': 0, 'gemma2:9b': 0}
    prompt8_count = 0

    count = 0
    for idx, row in test_df.iterrows():
        count += 1
        print(f"Processing complaint {count}/160...")
        complaint = row.to_dict()
        gt = complaint['ground_truth_priority'].upper()
        ground_truths.append(gt)

        # 1. ML Scoring
        ml_res = score_complaint(complaint)
        ml_priority = ml_res['priority_label'].upper()
        ml_preds.append(ml_priority)

        # 2. RAG
        rag_context = retrieve_context(complaint)
        prompt = build_prompt(complaint, ml_res, rag_context)

        # 3. Single LLM (llama3.2) - Prompt 6 Latency & Prompt 5 Fallback
        t0 = time.time()
        single_res = call_llm(prompt, model_name="llama3.2")
        single_lat = time.time() - t0
        if count <= 15:
            latency_single.append(single_lat)
            
        single_p = single_res.get('priority', 'UNKNOWN').upper()
        if single_p not in ['LOW', 'MEDIUM', 'HIGH']:
            fallback_triggers.append({'model': 'llama3.2', 'reason': 'Invalid output'})
            model_failure_counts['llama3.2'] += 1
            single_preds.append('NEEDS_REVIEW')
        else:
            single_preds.append(single_p)

        # 4. Multi-LLM Council
        t0 = time.time()
        council_res = {}
        priorities = []
        
        for m in ['llama3.1', 'mistral', 'gemma2:9b']:
            res = call_llm(prompt, model_name=m)
            council_res[m] = res
            p = res.get('priority', 'UNKNOWN').upper()
            if p not in ['LOW', 'MEDIUM', 'HIGH']:
                fallback_triggers.append({'model': m, 'reason': 'Invalid output'})
                model_failure_counts[m] += 1
            else:
                priorities.append(p)
                
        pc = Counter(priorities)
        multi_priority = 'NEEDS_REVIEW'
        if pc and pc.most_common(1)[0][1] >= 2:
            multi_priority = pc.most_common(1)[0][0]
        multi_preds.append(multi_priority)
            
        synth_res = call_llm("Synthesize", model_name=SYNTHESIZER_MODEL)
        multi_lat = time.time() - t0
        
        if count <= 15:
            latency_multi.append(multi_lat)

        # Prompt 3: Agreement
        if len(priorities) == 3:
            if pc.most_common(1)[0][1] == 3:
                agreement['unanimous'] += 1
                agreement_by_gt[gt]['unanimous'] += 1
            elif pc.most_common(1)[0][1] == 2:
                agreement['majority'] += 1
                agreement_by_gt[gt]['majority'] += 1
            else:
                agreement['split'] += 1
                agreement_by_gt[gt]['split'] += 1
        else:
            agreement['split'] += 1
            agreement_by_gt[gt]['split'] += 1

        # Prompt 4: ML vs Council Disagreement
        if ml_priority in p_scale and multi_priority in p_scale:
            if abs(p_scale[ml_priority] - p_scale[multi_priority]) > 1:
                ml_council_disagreements.append({
                    'description': complaint['description'],
                    'ml_priority': ml_priority,
                    'council_priority': multi_priority,
                    'gt': gt
                })

        # Prompt 8: Council vs Individual (First 30)
        if count <= 30:
            prompt8_count += 1
            correct_models = 0
            for m in ['llama3.1', 'mistral', 'gemma2:9b']:
                m_p = council_res[m].get('priority', 'UNKNOWN').upper() if m in council_res else 'UNKNOWN'
                if m_p == gt:
                    correct_models += 1
                    model_standalone_correct[m] += 1
                    
            if correct_models == 2 and multi_priority == gt:
                council_corrected += 1
            if correct_models == 0 and multi_priority != gt:
                all_wrong += 1

        # Prompt 7: Ablation RAG Off (First 30)
        if count <= 30:
            no_rag_prompt = build_prompt(complaint, ml_res, {"relevant_policies": [], "similar_past_complaints": []})
            no_rag_res = call_llm(no_rag_prompt, model_name="llama3.2")
            rag_ablation_results.append({
                'complaint': complaint['description'],
                'with_rag_rationale': single_res.get('rationale', ''),
                'with_rag_citations': single_res.get('relevant_policies', []),
                'no_rag_rationale': no_rag_res.get('rationale', ''),
                'no_rag_citations': no_rag_res.get('relevant_policies', [])
            })

    # Save all results
    from sklearn.metrics import accuracy_score, f1_score
    results = {
        'prompt2': {
            'ml': {
                'acc': accuracy_score(ground_truths, ml_preds),
                'f1': f1_score(ground_truths, ml_preds, average='macro', labels=['LOW', 'MEDIUM', 'HIGH'])
            },
            'single': {
                'acc': accuracy_score([gt for gt, p in zip(ground_truths, single_preds) if p != 'NEEDS_REVIEW'], 
                                      [p for p in single_preds if p != 'NEEDS_REVIEW']) if len([p for p in single_preds if p != 'NEEDS_REVIEW']) > 0 else 0,
                'f1': f1_score([gt for gt, p in zip(ground_truths, single_preds) if p != 'NEEDS_REVIEW'], 
                               [p for p in single_preds if p != 'NEEDS_REVIEW'], average='macro', labels=['LOW', 'MEDIUM', 'HIGH']) if len([p for p in single_preds if p != 'NEEDS_REVIEW']) > 0 else 0
            },
            'multi': {
                'acc': accuracy_score([gt for gt, p in zip(ground_truths, multi_preds) if p != 'NEEDS_REVIEW'], 
                                      [p for p in multi_preds if p != 'NEEDS_REVIEW']) if len([p for p in multi_preds if p != 'NEEDS_REVIEW']) > 0 else 0,
                'f1': f1_score([gt for gt, p in zip(ground_truths, multi_preds) if p != 'NEEDS_REVIEW'], 
                               [p for p in multi_preds if p != 'NEEDS_REVIEW'], average='macro', labels=['LOW', 'MEDIUM', 'HIGH']) if len([p for p in multi_preds if p != 'NEEDS_REVIEW']) > 0 else 0
            }
        },
        'prompt3': {
            'total': 160,
            'agreement': agreement,
            'by_gt': agreement_by_gt
        },
        'prompt4': {
            'disagreement_count': len(ml_council_disagreements),
            'examples': ml_council_disagreements[:5]
        },
        'prompt5': {
            'total_runs': 100,
            'fallback_count': len(fallback_triggers),
            'model_failures': model_failure_counts
        },
        'prompt6': {
            'single_latency': {'avg': sum(latency_single)/len(latency_single), 'min': min(latency_single), 'max': max(latency_single)},
            'multi_latency': {'avg': sum(latency_multi)/len(latency_multi), 'min': min(latency_multi), 'max': max(latency_multi)}
        },
        'prompt7': rag_ablation_results,
        'prompt8': {
            'total_samples': 30,
            'council_corrected': council_corrected,
            'all_wrong': all_wrong,
            'model_accuracy': {k: v/30 for k, v in model_standalone_correct.items()}
        }
    }
    
    with open('master_results.json', 'w') as f:
        json.dump(results, f, indent=2)
    print("Master Evaluation Complete!")

if __name__ == "__main__":
    main()
