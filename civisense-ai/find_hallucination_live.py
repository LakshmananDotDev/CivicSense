import json
import pandas as pd
from llm_orchestrator_blind import call_llm, build_prompt
from scoring_service import score_complaint
from rag_pipeline import retrieve_context

with open('policy_documents.json', 'r') as f:
    policies = json.dumps(json.load(f))

df = pd.read_csv('synthetic_complaints.csv')
from sklearn.model_selection import train_test_split
_, test_df = train_test_split(df, test_size=0.2, random_state=42)

count = 0
hallucinations = []
for idx, row in test_df.iterrows():
    if count >= 3: break
    c = row.to_dict()
    ml_res = score_complaint(c)
    rag_ctx = retrieve_context(c)
    prompt_norag = build_prompt(c, ml_res, {'relevant_policies': [], 'similar_past_complaints': []})
    
    res = call_llm(prompt_norag, model_name='llama3.1')
    rationale = res.get('rationale', '')
    print(f'Checking: {rationale}')
    
    # Simple heuristic: look for 'policy', 'SLA', 'Act' in the rationale.
    if 'policy' in rationale.lower() or 'sla' in rationale.lower():
        hallucinations.append({'desc': c['description'], 'norag_rationale': rationale, 'retrieved': rag_ctx['relevant_policies']})
        count += 1
        with open('hallucinations.json', 'w') as f: json.dump(hallucinations, f, indent=2)

with open('hallucinations.json', 'w') as f:
    json.dump(hallucinations, f, indent=2)
