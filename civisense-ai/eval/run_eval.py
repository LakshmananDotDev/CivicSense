"""
Compares CiviSense prioritisation pipelines on eval/realistic_cases.json.

Run from civisense-ai/:
    .venv\\Scripts\\python.exe eval\\run_eval.py                 # all local configs
    .venv\\Scripts\\python.exe eval\\run_eval.py --models llama3.2 # just one LLM
    (set GROQ_API_KEY in .env to also run the Groq configs)

LLM answers are cached in eval/cache/<model>.json, so an interrupted run resumes
and re-running only recomputes the metrics. Delete the cache to re-query.
Results: eval/results.json and eval/REPORT.md
"""
import argparse
import json
import os
import sys
import time
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)
os.chdir(ROOT)  # chroma_store and models/ are relative paths

from scoring_service import score_complaint  # noqa: E402
from rag_pipeline import retrieve_context  # noqa: E402
import llm_orchestrator as orch  # noqa: E402

# Seeded ward statistics (same as the backend's DataSeeder).
WARDS = {
    "Anna Nagar": dict(ward_population_density=15000.0, ward_vulnerability_score=0.3, ward_school_count=45, ward_hospital_count=12),
    "T Nagar": dict(ward_population_density=22000.0, ward_vulnerability_score=0.4, ward_school_count=30, ward_hospital_count=18),
    "Velachery": dict(ward_population_density=18000.0, ward_vulnerability_score=0.6, ward_school_count=25, ward_hospital_count=8),
    "Adyar": dict(ward_population_density=12000.0, ward_vulnerability_score=0.2, ward_school_count=35, ward_hospital_count=15),
    "Guindy": dict(ward_population_density=10000.0, ward_vulnerability_score=0.3, ward_school_count=20, ward_hospital_count=10),
}
LABELS = ["LOW", "MEDIUM", "HIGH"]
LOCAL_MODELS = ["gemma3:270m", "llama3.2", "llama3.1", "mistral"]
COUNCIL = ["llama3.2", "llama3.1", "mistral"]
GROQ_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"]


def to_complaint(case):
    return dict(category=case["category"], description=case["description"], ward_name=case["ward"],
                repeat_count=case["repeat"], days_since_reported=case["days"], **WARDS[case["ward"]])


def norm(p):
    p = str(p or "").strip().upper()
    return p if p in LABELS else "NEEDS_REVIEW"


def final_priority(llm_priority, ml):
    """Mirrors explainability.build_explanation_card: LLM decides, hazards never go below HIGH."""
    p = norm(llm_priority)
    if ml.get("hazards") and p in ("LOW", "MEDIUM"):
        p = "HIGH"
    return p


def load_cache(name):
    path = os.path.join(HERE, "cache", name.replace(":", "_").replace("/", "_") + ".json")
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            return path, json.load(f)
    return path, {}


TAG = ""


def query_model(model, provider, cases, prepared):
    path, cache = load_cache(f"{provider}_{model}{TAG}")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for case in cases:
        key = str(case["id"])
        if key in cache:
            continue
        prompt = orch.build_prompt(to_complaint(case), prepared[key]["ml"], prepared[key]["rag"])
        t = time.time()
        if provider == "groq":
            orch.GROQ_MODEL = model
            out = None
            for attempt in range(4):  # free tier is ~30 requests/min: pace and back off
                time.sleep(2.2 if attempt == 0 else 15 * attempt)
                out = orch.call_groq(prompt)
                if out is not None:
                    break
            if out is None:
                print(f"  [{model}] case {key}: Groq failed 4 times, not cached; rerun to retry", flush=True)
                continue
        else:
            out = orch.call_ollama(prompt, model_name=model)
        cache[key] = {"priority": out.get("priority"), "rationale": out.get("rationale"), "seconds": round(time.time() - t, 2)}
        with open(path, "w", encoding="utf-8") as f:
            json.dump(cache, f, indent=1)
        print(f"  [{model}] case {key}: {norm(out.get('priority'))} (label {case['label']}) {cache[key]['seconds']}s", flush=True)
    # Cases that failed this run count as NEEDS_REVIEW (not cached, so a rerun retries them).
    missing = {str(c["id"]): {"priority": None, "rationale": "no answer", "seconds": 0.0} for c in cases}
    return {**missing, **cache}


def metrics(preds, cases):
    gold = [c["label"] for c in cases]
    n = len(gold)
    out = {"n": n, "accuracy": sum(p == g for p, g in zip(preds, gold)) / n}
    f1s = []
    for lab in LABELS:
        tp = sum(p == lab and g == lab for p, g in zip(preds, gold))
        fp = sum(p == lab and g != lab for p, g in zip(preds, gold))
        fn = sum(p != lab and g == lab for p, g in zip(preds, gold))
        prec = tp / (tp + fp) if tp + fp else 0.0
        rec = tp / (tp + fn) if tp + fn else 0.0
        f1s.append(2 * prec * rec / (prec + rec) if prec + rec else 0.0)
        out[f"{lab.lower()}_recall"] = rec
        out[f"{lab.lower()}_precision"] = prec
    out["macro_f1"] = sum(f1s) / 3
    rank = {"LOW": 1, "MEDIUM": 2, "HIGH": 3}
    out["within_one_level"] = sum(p in rank and abs(rank[p] - rank[g]) <= 1 for p, g in zip(preds, gold)) / n
    out["dangerous_misses"] = sum(g == "HIGH" and p == "LOW" for p, g in zip(preds, gold))
    out["needs_review"] = sum(p == "NEEDS_REVIEW" for p in preds)
    traps = [i for i, c in enumerate(cases) if c.get("trap")]
    out["trap_accuracy"] = sum(preds[i] == gold[i] for i in traps) / len(traps) if traps else None
    out["confusion"] = {g: dict(Counter(p for p, gg in zip(preds, gold) if gg == g)) for g in LABELS}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", nargs="*", help="Local models to run (default: all)")
    ap.add_argument("--skip-council", action="store_true")
    ap.add_argument("--no-groq", action="store_true")
    ap.add_argument("--cases", default="realistic_cases.json", help="Test file in eval/")
    ap.add_argument("--tag", default="", help="Cache/report suffix, e.g. v2 after a prompt change")
    ap.add_argument("--groq-models", nargs="*", help="Groq models to run (default: all)")
    args = ap.parse_args()
    global TAG
    TAG = f"_{args.tag}" if args.tag else ""

    with open(os.path.join(HERE, args.cases), encoding="utf-8") as f:
        cases = json.load(f)["cases"]

    print(f"Preparing ML scores and retrieval for {len(cases)} cases...", flush=True)
    prepared = {}
    for case in cases:
        c = to_complaint(case)
        prepared[str(case["id"])] = {"ml": score_complaint(c), "rag": retrieve_context(c)}

    configs = {
        "ML model only (original)": [norm(prepared[str(c["id"])]["ml"]["ml_priority_label"]) for c in cases],
        "ML + hazard rule": [norm(prepared[str(c["id"])]["ml"]["priority_label"]) for c in cases],
    }
    latency = {}

    models = [] if args.models == ["none"] else (args.models or LOCAL_MODELS)
    answers = {}
    for m in models:
        print(f"Querying {m}...", flush=True)
        answers[m] = query_model(m, "ollama", cases, prepared)
        raw = [norm(answers[m][str(c["id"])]["priority"]) for c in cases]
        configs[f"{m} (LLM alone)"] = raw
        configs[f"{m} + hazard rule (current pipeline)"] = [
            final_priority(answers[m][str(c["id"])]["priority"], prepared[str(c["id"])]["ml"]) for c in cases]
        latency[m] = sum(a["seconds"] for a in answers[m].values()) / len(answers[m])

    if not args.skip_council and all(m in answers for m in COUNCIL):
        votes_final = []
        for c in cases:
            votes = [norm(answers[m][str(c["id"])]["priority"]) for m in COUNCIL]
            top, count = Counter(v for v in votes if v in LABELS).most_common(1)[0] if any(v in LABELS for v in votes) else ("NEEDS_REVIEW", 0)
            council = top if count >= 2 else "NEEDS_REVIEW"
            votes_final.append(final_priority(council, prepared[str(c["id"])]["ml"]))
        configs["Council (llama3.2+llama3.1+mistral) + hazard rule"] = votes_final
        latency["Council (llama3.2+llama3.1+mistral) + hazard rule"] = sum(latency[m] for m in COUNCIL)

    if orch.GROQ_API_KEY and not args.no_groq:
        groq_answers = {}
        for m in (args.groq_models or GROQ_MODELS):
            print(f"Querying Groq {m}...", flush=True)
            ans = groq_answers[m] = query_model(m, "groq", cases, prepared)
            configs[f"Groq {m} (LLM alone)"] = [norm(ans[str(c["id"])]["priority"]) for c in cases]
            configs[f"Groq {m} + hazard rule"] = [final_priority(ans[str(c["id"])]["priority"], prepared[str(c["id"])]["ml"]) for c in cases]
            latency[f"Groq {m}"] = sum(a["seconds"] for a in ans.values()) / len(ans)
        council = []
        for c in cases:
            if len(groq_answers) < 3:
                break
            votes = [norm(groq_answers[m][str(c["id"])]["priority"]) for m in GROQ_MODELS]
            valid = [v for v in votes if v in LABELS]
            top, count = Counter(valid).most_common(1)[0] if valid else ("NEEDS_REVIEW", 0)
            council.append(final_priority(top if count >= 2 else "NEEDS_REVIEW", prepared[str(c["id"])]["ml"]))
        if len(council) == len(cases):
            configs["Groq council (3 models, majority) + hazard rule"] = council
            latency["Groq council"] = sum(latency[f"Groq {m}"] for m in GROQ_MODELS)

    results = {name: metrics(preds, cases) for name, preds in configs.items()}
    for name in results:
        for m, sec in latency.items():
            if name.startswith(m):
                results[name]["avg_seconds"] = round(sec, 1)
    per_case = [{"id": c["id"], "label": c["label"], "description": c["description"], **{k: v[i] for k, v in configs.items()}}
                for i, c in enumerate(cases)]
    with open(os.path.join(HERE, f"results{TAG}.json"), "w", encoding="utf-8") as f:
        json.dump({"summary": results, "per_case": per_case}, f, indent=1)

    lines = ["# CiviSense prioritisation evaluation", "",
             f"{len(cases)} hand-written cases (eval/{args.cases}). Labels are a rubric-based judgement, not official ground truth.", "",
             "| Configuration | Accuracy | Macro-F1 | HIGH recall | LOW recall | Within 1 level | HIGH labelled LOW | Needs review | Trap cases | Avg s |",
             "|---|---|---|---|---|---|---|---|---|---|"]
    for name, r in results.items():
        lines.append(f"| {name} | {r['accuracy']:.0%} | {r['macro_f1']:.2f} | {r['high_recall']:.0%} | {r['low_recall']:.0%} | "
                     f"{r['within_one_level']:.0%} | {r['dangerous_misses']} | {r['needs_review']} | {r['trap_accuracy']:.0%} | {r.get('avg_seconds', '<0.1')} |")
    with open(os.path.join(HERE, "REPORT.md" if not TAG else f"REPORT{TAG}.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
