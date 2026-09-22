import json
from sklearn.metrics import accuracy_score, f1_score

with open('final_eval_160.json', 'r') as f:
    data = json.load(f)

results = data['results']
errors = data['errors']
single_latencies = data['single_latencies']
council_latencies = data['council_latencies']

gts = [r['gt'] for r in results]
ml = [r['ml'] for r in results]
single = [r['single'] for r in results]
council = [r['council'] for r in results]

f1_ml = f1_score(gts, ml, average='macro', labels=['LOW', 'MEDIUM', 'HIGH'])
f1_single = f1_score(gts, single, average='macro', labels=['LOW', 'MEDIUM', 'HIGH'])
f1_council = f1_score(gts, council, average='macro', labels=['LOW', 'MEDIUM', 'HIGH'])
print(f'Macro F1 -> ML: {f1_ml:.3f}, Single: {f1_single:.3f}, Council: {f1_council:.3f}')

unanimous = 0
majority = 0
disagreement = 0
medium_cluster = 0
for r in results:
    preds = list(r['council_preds'].values())
    valid_preds = [p for p in preds if p in ['LOW', 'MEDIUM', 'HIGH']]
    if len(set(valid_preds)) == 1 and len(valid_preds) == 3:
        unanimous += 1
    elif len(valid_preds) > 0 and r['council'] != 'NEEDS_REVIEW':
        majority += 1
    else:
        disagreement += 1
        if r['gt'] == 'MEDIUM':
            medium_cluster += 1
print(f'Agreement -> Unanimous: {unanimous/160*100:.1f}%, Majority: {majority/160*100:.1f}%, Full Disagreement: {disagreement/160*100:.1f}%')
print(f'Disagreements clustering around MEDIUM GT: {medium_cluster} out of {disagreement}')

severities = {'LOW': 1, 'MEDIUM': 2, 'HIGH': 3}
ml_diverge = 0
print('Divergence examples:')
for r in results:
    if r['council'] == 'NEEDS_REVIEW': continue
    ml_v = severities.get(r['ml'], -99)
    c_v = severities.get(r['council'], -99)
    if ml_v > 0 and c_v > 0 and abs(ml_v - c_v) > 1:
        ml_diverge += 1
        if ml_diverge <= 3:
            print(f'ID {r["id"]}: GT={r["gt"]}, ML={r["ml"]}, Council={r["council"]}. Desc: {r["desc"]}')
print(f'ML vs Council >1 level divergence rate: {ml_diverge/160*100:.1f}%')

print(f'Single Latency -> Avg: {sum(single_latencies)/160:.1f}s, Min: {min(single_latencies):.1f}s, Max: {max(single_latencies):.1f}s')
print(f'Council Latency -> Avg: {sum(council_latencies)/160:.1f}s, Min: {min(council_latencies):.1f}s, Max: {max(council_latencies):.1f}s')

fallback_rate = sum(errors.values()) / 160 * 100
print(f'Fallback Rate: {fallback_rate:.1f}%')
print(f'Errors by model: {errors}')

c30_gts = gts[:30]
llama30 = [r['council_preds']['llama3.1'] for r in results[:30]]
mistral30 = [r['council_preds']['mistral'] for r in results[:30]]
gemma30 = [r['council_preds']['gemma2:9b'] for r in results[:30]]
council30 = council[:30]

print(f'Standalone Acc (N=30) -> llama3.1: {accuracy_score(c30_gts, llama30):.3f}, mistral: {accuracy_score(c30_gts, mistral30):.3f}, gemma2: {accuracy_score(c30_gts, gemma30):.3f}')
correction = 0
all_wrong = 0
for i in range(30):
    correct_count = (llama30[i] == c30_gts[i]) + (mistral30[i] == c30_gts[i]) + (gemma30[i] == c30_gts[i])
    if correct_count == 2 and council30[i] == c30_gts[i]:
        correction += 1
    if correct_count == 0 and council30[i] != c30_gts[i]:
        all_wrong += 1
print(f'Corrections by majority: {correction}/30')
print(f'All models wrong: {all_wrong}/30')
