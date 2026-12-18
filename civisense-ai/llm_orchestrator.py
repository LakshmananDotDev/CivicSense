# PHASE 2 EXTENSION (future work — not implemented):
# Replace single call_llm() with a council of N models (OpenAI + Ollama-hosted).
# Each model receives the identical prompt from build_prompt().
# Aggregate via: majority vote on `priority`, and a synthesis call that asks one
# model to merge the N rationales into a single coherent explanation.
# Track which model(s) contributed per complaint, for the ablation study section.

import os
import json
import logging
import requests
import os
from scoring_service import score_complaint
from rag_pipeline import retrieve_context
from explainability import build_explanation_card, log_council_results
from collections import Counter
from dotenv import load_dotenv

# Reads civisense-ai/.env (GROQ_API_KEY etc.) if it exists; real env vars win.
load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# --- Hosted LLM (Groq) ---
# "auto": use Groq when GROQ_API_KEY is set, else local Ollama.
# "groq" / "ollama": force one.
LLM_PROVIDER = os.getenv("LLM_PROVIDER", "auto").lower()
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "").strip()
GROQ_MODEL = os.getenv("GROQ_MODEL", "qwen/qwen3.8-27b")
# Tried in order when the main model is rate-limited or down. Each Groq model has its own free quota.
GROQ_FALLBACK_MODELS = [
    m.strip() for m in os.getenv("GROQ_FALLBACK_MODELS", "openai/gpt-oss-120b,openai/gpt-oss-20b").split(",") if m.strip()
]
# Local Ollama as a last resort is off by default: it needs a GPU this machine doesn't have room for.
OLLAMA_FALLBACK = os.getenv("OLLAMA_FALLBACK", "false").lower() in ("1", "true", "yes")
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
USE_GROQ = bool(GROQ_API_KEY) and LLM_PROVIDER in ("auto", "groq")
if LLM_PROVIDER == "groq" and not GROQ_API_KEY:
    logger.warning("LLM_PROVIDER=groq but GROQ_API_KEY is not set; using local Ollama.")
logger.info("LLM provider: %s", (
    f"Groq {[GROQ_MODEL] + GROQ_FALLBACK_MODELS}" + (" then local Ollama" if OLLAMA_FALLBACK else "")
) if USE_GROQ else "local Ollama")

# --- Phase 2 Configuration ---
# Multi-LLM council: several models answer independently and the priority is decided by majority vote.
# With Groq the council is GROQ_MODEL + GROQ_FALLBACK_MODELS (three different model families), called in parallel.
COUNCIL_MODE_ENABLED = os.getenv("COUNCIL_MODE", "false").lower() in ("1", "true", "yes")
# llama3.2 (3B, Q4) fits a 4 GB GPU. gemma3:270m was tried and is too small to
# reason: it echoed phrases from the prompt back as its "rationale".
DEFAULT_LLM_MODEL = os.getenv("CIVISENSE_LLM_MODEL", "llama3.2")
COUNCIL_MODELS = [
    model.strip()
    for model in os.getenv("CIVISENSE_COUNCIL_MODELS", DEFAULT_LLM_MODEL).split(",")
    if model.strip()
]
SYNTHESIZER_MODEL = os.getenv("CIVISENSE_SYNTHESIZER_MODEL", DEFAULT_LLM_MODEL)
if USE_GROQ:
    COUNCIL_MODELS = [
        m.strip() for m in os.getenv("CIVISENSE_COUNCIL_MODELS", ",".join([GROQ_MODEL] + GROQ_FALLBACK_MODELS)).split(",")
        if m.strip()
    ]
    SYNTHESIZER_MODEL = os.getenv("CIVISENSE_SYNTHESIZER_MODEL", GROQ_MODEL)
logger.info("Council mode: %s", f"ON {COUNCIL_MODELS}" if COUNCIL_MODE_ENABLED else "off (single model)")

# Valid categories for safety filter
VALID_CATEGORIES = {"POTHOLE", "GARBAGE", "WATER_LEAKAGE", "STREETLIGHT", "OTHER"}

def build_prompt(complaint: dict, ml_score: dict, rag_context: dict) -> str:
    """
    Constructs the exact prompt fed to the LLM.
    """
    system_role = (
        "You are an urban civic planning assistant helping a municipal officer prioritize citizen complaints. "
        "Base your reasoning on the complaint text and the data below. Do not invent policies, statistics or facts."
    )

    complaint_details = f"""
--- COMPLAINT ---
Category: {complaint.get('category')}
Description: {complaint.get('description')}
Ward: {complaint.get('ward_name', 'Unknown')} (vulnerability score {complaint.get('ward_vulnerability_score', 'Unknown')} on a 0-1 scale)
Times reported: {int(complaint.get('repeat_count') or 0) + 1}. Days since first reported: {complaint.get('days_since_reported', 0)}
"""

    hazards = ml_score.get("hazards") or []
    top_features = ml_score.get("shap_features", {}).get("top_features", [])
    ml_data = f"""
--- AUTOMATED SCORE ---
Statistical model label: {ml_score.get('ml_priority_label', ml_score.get('priority_label'))} (score {ml_score.get('ml_impact_score', ml_score.get('impact_score'))}/100)
How that model works: it only sees the category, ward statistics, repeat count, days open, and whether the text contains one of
"accident, children, school, hospital, flooding, injury". It does not understand what the complaint is about.
Main factors: {", ".join(f["feature"] for f in top_features) or "none"}
Life-safety hazards detected in the text: {", ".join(hazards) if hazards else "none"}
"""

    policies = rag_context.get("relevant_policies", [])
    if policies:
        policy_block = "\n\n".join(policies)
    else:
        policy_block = "No municipal policy matched this complaint closely. Do not cite any policy."
    rag_data = f"""
--- MATCHING MUNICIPAL POLICIES ---
{policy_block}

--- SIMILAR PAST COMPLAINTS IN THIS WARD ---
{json.dumps(rag_context.get('similar_past_complaints', []), indent=2)}
"""

    instructions = """
--- TASK ---
1. Decide the priority from what the complaint actually describes, using this rubric:
   - "high": people could be injured or killed now, or a failure is causing serious harm right now
     (animals, fire, gas, electricity, structural failure, uncovered holes, injuries already happening,
     homes flooding, emergency access blocked, hazardous waste exposed to the public).
   - "medium": a real problem that disrupts daily life, health or movement for many people and needs action within
     days, but with no immediate danger (failed services, sanitation backlogs, persistent leaks, damaged roads).
   - "low": cosmetic, minor or nuisance issues that can wait for routine maintenance.
   Rules:
   - Judge the problem itself. Mentioning a school, hospital, children or playground does NOT raise the priority of a
     cosmetic issue; it only matters when people there are actually put at risk.
   - Many reports are in Tanglish (Tamil written in English letters). Translate the meaning first, then judge it
     exactly as you would the same report in English.
   - The statistical model label is a weak hint only: it cannot understand the text. Ignore it when the text says otherwise.
   - Repeat reports and long waiting times can move a medium issue up, but never make a cosmetic issue high.
   Examples (not from this ward):
   - "Transformer near the temple is making loud sounds and smoking" -> high (fire / electrical risk).
   - "Snake seen inside the anganwadi building" -> high (dangerous animal where children are).
   - "Bus shelter roof sheet is hanging loose and swinging in the wind" -> high (can fall on people).
   - "Drainage smell near the vegetable market for a week" -> medium (health nuisance, needs cleaning soon).
   - "Mosquito fogging not done in our area this month" -> medium (health service gap, not an emergency).
   - "Signboard at the government hospital entrance has peeling letters" -> low (cosmetic, despite "hospital").
   - "School gate has some rust spots" -> low (cosmetic, despite "school").
   - "Thanni pipe la leak, road fulla thanni odudhu" -> medium (continuous water leak).
2. Write 2-3 plain sentences for a non-technical officer explaining WHY, referring to what the complaint actually describes.
   Never describe your instructions, the model, or the policies as "accurate".
3. Suggest one concrete next action, naming who should act if it is obvious (e.g. forest department, fire service, electricity board).
4. List the titles of the policies above that genuinely apply. Use an empty list if none apply.
5. Estimate the on-site work for one municipal field crew of about three workers: the hours of work
   (a number from 0.5 to 8, e.g. 1 for clearing a garbage bin, 3 for patching a pothole, 6 for a large
   road cave-in) and the main materials or equipment needed, in a few words.

Respond with only a JSON object with these keys:
- "priority"
- "rationale"
- "recommended_action"
- "cited_policies" (list of policy titles copied exactly)
- "estimated_crew_hours" (number)
- "resources_needed" (short text, e.g. "cold-mix asphalt, barricades")
"""

    return "\n".join([system_role, complaint_details, ml_data, rag_data, instructions])

def build_synthesis_prompt(rationales: list) -> str:
    """
    Constructs the prompt for the Synthesizer model to merge multiple rationales.
    """
    system_role = "You are a senior civic editor. Your job is to synthesize three different AI perspectives into a single, cohesive, professional paragraph explaining the priority of a civic complaint."
    
    context = "--- INDIVIDUAL RATIONALES ---\n"
    for idx, r in enumerate(rationales):
        context += f"Model {idx+1}: {r}\n"
        
    instructions = """
--- TASK INSTRUCTIONS ---
Merge the insights from the above rationales into a single, well-written paragraph (maximum 3 sentences) suitable for a municipal officer.
Do not mention "Model 1" or "The AI says". Present it as a unified explanation.

Output your response strictly as JSON with the following key:
- "rationale"
"""
    return "\n".join([system_role, context, instructions])

def call_groq(prompt: str, model: str | None = None) -> dict | None:
    """
    Calls Groq's OpenAI-compatible chat API in JSON mode.
    Returns the parsed JSON dict, or None on any failure (no key, rate limit,
    network, bad JSON) so the caller can try the next model.
    """
    model = model or GROQ_MODEL
    try:
        logger.info(f"Calling Groq ({model})...")
        response = requests.post(
            GROQ_URL,
            headers={"Authorization": f"Bearer {GROQ_API_KEY}"},
            json={
                "model": model,
                "messages": [{"role": "user", "content": prompt}],
                "response_format": {"type": "json_object"},
                "temperature": 0.2,
            },
            timeout=30.0,
        )
        if response.status_code != 200:
            # 401 bad key, 429 free-tier rate limit, 5xx outage. Never log the key.
            logger.warning(f"Groq returned HTTP {response.status_code}: {response.text[:200]}")
            return None
        content = response.json()["choices"][0]["message"]["content"]
        result = json.loads(content)
        return result if isinstance(result, dict) else None
    except Exception as e:
        logger.warning(f"Groq call to {model} failed ({type(e).__name__}).")
        return None


def call_llm(prompt: str, retry_for_json: bool = False, model_name: str = DEFAULT_LLM_MODEL) -> dict:
    """
    Groq main model, then Groq fallback models, then (only if OLLAMA_FALLBACK) local Ollama.
    If everything fails the complaint is marked for manual review rather than guessed.
    """
    if USE_GROQ and not retry_for_json:
        for model in [GROQ_MODEL] + [m for m in GROQ_FALLBACK_MODELS if m != GROQ_MODEL]:
            result = call_groq(prompt, model)
            if result is not None:
                return result
            logger.warning(f"Groq model {model} unavailable; trying the next one.")
        if not OLLAMA_FALLBACK:
            return {
                "priority": "needs_review",
                "rationale": "The AI service could not reach any hosted model (rate limit or outage).",
                "recommended_action": "Manual review required by officer.",
            }
        logger.warning("All Groq models failed; falling back to local Ollama.")
    return call_ollama(prompt, retry_for_json=retry_for_json, model_name=model_name)


def call_ollama(prompt: str, retry_for_json: bool = False, model_name: str = DEFAULT_LLM_MODEL) -> dict:
    """
    Calls the local Ollama API with the structured prompt.
    Includes a JSON safety net: if the model fails to output parseable JSON, it retries once
    with a stricter instruction.
    
    *ARCHITECTURAL NOTE*: 
    We deliberately chose the local `llama3.2` model here over OpenAI. 
    This aligns with the constraint of keeping everything on one local inference runtime 
    and acts as a deliberate cost/accessibility tradeoff for the paper's limitations discussion.
    """
    ollama_base_url = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
    url = f"{ollama_base_url}/api/generate"
    
    # If this is a retry because the first response wasn't valid JSON, append a forceful instruction.
    final_prompt = prompt
    if retry_for_json:
        logger.warning(f"Retrying LLM call with strict JSON enforcement for {model_name}...")
        final_prompt += "\n\nCRITICAL INSTRUCTION: Your previous response was not valid JSON. You MUST return ONLY a valid JSON object. Do not include any conversational text or markdown blocks."
        
    payload = {
        "model": model_name,
        "prompt": final_prompt,
        "format": "json",
        "stream": False,
        "options": {"temperature": 0.2}
    }

    try:
        logger.info(f"Calling local Ollama LLM ({model_name})...")
        # A 3B model on a 4 GB GPU needs extra time for cold starts; Spring waits up to 180 s.
        response = requests.post(url, json=payload, timeout=150.0)
        response.raise_for_status()
        
        content = response.json().get("response", "")
        
        try:
            return json.loads(content)
        except json.JSONDecodeError:
            logger.error(f"Failed to parse LLM response as JSON. Raw output: {content}")
            if not retry_for_json:
                return call_ollama(prompt, retry_for_json=True, model_name=model_name)
            else:
                return {
                    "priority": "needs_review",
                    "rationale": f"{model_name} failed to output parseable JSON format.",
                    "recommended_action": "Manual review required by officer."
                }
                
    except requests.exceptions.RequestException as e:
        logger.error(f"Ollama network error: {e}")
        return {
            "priority": "needs_review",
            "rationale": "LLM orchestration failed due to a network error connecting to local Ollama.",
            "recommended_action": "Manual review required by officer."
        }
    except Exception as e:
        logger.error(f"Unexpected LLM error: {e}")
        return {
            "priority": "needs_review",
            "rationale": f"LLM orchestration failed due to an unexpected error.",
            "recommended_action": "Manual review required by officer."
        }

def _council_member(prompt: str, model: str) -> dict | None:
    if USE_GROQ:
        return call_groq(prompt, model)
    res = call_ollama(prompt, model_name=model)
    return None if str(res.get("priority", "")).lower() == "needs_review" else res


def run_council(prompt: str) -> tuple[dict, dict]:
    """
    Every council model answers the same prompt independently (in parallel on Groq).
    - Priority: majority vote. No majority (e.g. high / medium / low) -> needs_review for an officer.
      A model that fails (rate limit, outage, bad JSON) abstains; if only one answers, its vote is
      used and flagged.
    - Rationale: the synthesizer merges the rationales of the models in the majority.
    - Action, resources and citations come from the majority; crew hours are their median.
    """
    from concurrent.futures import ThreadPoolExecutor

    if USE_GROQ:
        with ThreadPoolExecutor(max_workers=len(COUNCIL_MODELS)) as pool:
            answers = list(pool.map(lambda m: _council_member(prompt, m), COUNCIL_MODELS))
    else:
        answers = [_council_member(prompt, m) for m in COUNCIL_MODELS]  # one GPU: one model at a time
    council_results = {m: (a or {"priority": "abstained"}) for m, a in zip(COUNCIL_MODELS, answers)}

    votes = []
    for model, ans in zip(COUNCIL_MODELS, answers):
        p = str((ans or {}).get("priority", "")).strip().lower()
        votes.append({"model": model, "priority": p if p in ("low", "medium", "high") else "abstained"})
    valid = [v for v in votes if v["priority"] != "abstained"]
    counts = Counter(v["priority"] for v in valid)

    if not valid:
        return council_results, {
            "priority": "needs_review",
            "rationale": "None of the council models could be reached (rate limit or outage).",
            "recommended_action": "Manual review required by officer.",
            "council_votes": votes,
        }

    top, top_count = counts.most_common(1)[0]
    if len(valid) >= 2 and top_count < 2:
        return council_results, {
            "priority": "needs_review",
            "rationale": "The council models disagreed (" + ", ".join(f"{short_name(v['model'])}: {v['priority']}" for v in valid)
                         + "), so an officer should decide.",
            "recommended_action": "Manual review required by officer.",
            "council_votes": votes,
            "council_note": "Council split with no majority: needs your judgement.",
        }

    majority = [ans for ans, v in zip(answers, votes) if v["priority"] == top]
    rationales = [str(a.get("rationale", "")).strip() for a in majority if a.get("rationale")]
    final_rationale = rationales[0] if rationales else ""
    if len(rationales) > 1:
        synth = call_groq(build_synthesis_prompt(rationales), SYNTHESIZER_MODEL) if USE_GROQ \
            else call_ollama(build_synthesis_prompt(rationales), model_name=SYNTHESIZER_MODEL)
        if synth and synth.get("rationale") and str(synth.get("priority", "")).lower() != "needs_review":
            final_rationale = synth["rationale"]

    cited = []
    for a in majority:
        for t in a.get("cited_policies") or []:
            if isinstance(t, str) and t not in cited:
                cited.append(t)
    hours = sorted(float(a["estimated_crew_hours"]) for a in majority
                   if isinstance(a.get("estimated_crew_hours"), (int, float)))

    dissent = [v for v in valid if v["priority"] != top]
    if len(valid) == 1:
        note = f"Only {short_name(valid[0]['model'])} answered; the other council models were unavailable."
    elif dissent:
        note = f"Council agreed {top_count} of {len(valid)}: " + ", ".join(
            f"{short_name(v['model'])} said {v['priority']}" for v in dissent) + "."
    else:
        note = None

    llm_result = {
        "priority": top,
        "rationale": final_rationale,
        "recommended_action": next((a.get("recommended_action") for a in majority if a.get("recommended_action")), "Manual review."),
        "cited_policies": cited,
        "estimated_crew_hours": hours[len(hours) // 2] if hours else None,
        "resources_needed": next((a.get("resources_needed") for a in majority if a.get("resources_needed")), None),
        "council_votes": votes,
        "council_note": note,
    }
    return council_results, llm_result


def short_name(model: str) -> str:
    """'openai/gpt-oss-120b' -> 'gpt-oss-120b'."""
    return model.split("/")[-1]


def orchestrate(complaint: dict) -> dict:
    """
    Main orchestration function.
    Chains Module 02 (ML Scoring), Module 03 (RAG Retrieval), and LLM reasoning.
    """
    # 1. Safety / Scope Filter
    cat = complaint.get("category", "").upper()
    desc = complaint.get("description", "").strip()
    
    if cat not in VALID_CATEGORIES or not desc or len(desc) < 5:
        logger.warning("Complaint failed safety/scope filter.")
        fallback_reason = "Automated pipeline skipped: Invalid category or insufficient description."
        return build_explanation_card(
            ml_result={},
            rag_context={},
            llm_result={"priority": "needs_review", "rationale": fallback_reason, "recommended_action": "Manual intake review required."},
            fallback_reason=fallback_reason
        )
        
    # 2. ML Scoring (Module 02)
    logger.info("Executing ML Scoring...")
    ml_result = score_complaint(complaint)
    
    # 3. RAG Retrieval (Module 03)
    logger.info("Executing RAG Retrieval...")
    rag_context = retrieve_context(complaint)
    
    # 4. Prompt Generation & LLM Reasoning
    logger.info("Building prompt...")
    prompt = build_prompt(complaint, ml_result, rag_context)
    
    if not COUNCIL_MODE_ENABLED:
        logger.info("Running Single LLM Mode...")
        llm_result = call_llm(prompt, model_name=DEFAULT_LLM_MODEL)
    else:
        logger.info("Running Multi-LLM Council Mode...")
        council_results, llm_result = run_council(prompt)
        # Log ablation data
        log_council_results(council_results, llm_result)

    # Combine results for the final payload using Module 08 logic
    return build_explanation_card(
        ml_result=ml_result,
        rag_context=rag_context,
        llm_result=llm_result
    )
