import os
import json
import logging
import requests
import os
from scoring_service import score_complaint
from rag_pipeline import retrieve_context
from explainability import build_explanation_card, log_council_results
from collections import Counter

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# --- Phase 2 Configuration ---
COUNCIL_MODE_ENABLED = True
COUNCIL_MODELS = ["llama3.1", "mistral", "gemma2:9b"]
SYNTHESIZER_MODEL = "llama3.1"

# Valid categories for safety filter
VALID_CATEGORIES = {"POTHOLE", "GARBAGE", "WATER_LEAKAGE", "STREETLIGHT", "OTHER"}

def build_prompt(complaint: dict, ml_score: dict, rag_context: dict) -> str:
    """
    Constructs the exact prompt fed to the LLM. BLIND VARIANT - NO ML DATA.
    """
    system_role = "You are an urban civic planning assistant helping a municipal officer prioritize infrastructure complaints. Base your reasoning only on the data provided below. Do not invent policies or statistics not given to you."
    
    complaint_details = f"""
--- COMPLAINT DETAILS ---
Category: {complaint.get('category')}
Description: {complaint.get('description')}
Ward Name: {complaint.get('ward_name', 'Unknown')}
Ward Vulnerability Score: {complaint.get('ward_vulnerability_score', 'Unknown')}
"""

    rag_data = f"""
--- RETRIEVED CONTEXT ---
Policies:
{json.dumps(rag_context.get('relevant_policies', []), indent=2)}

Similar Past Complaints in Ward:
{json.dumps(rag_context.get('similar_past_complaints', []), indent=2)}
"""

    instructions = """
--- TASK INSTRUCTIONS ---
Based on the data above:
1. Assign a priority label (low, medium, or high).
2. Write a 2-3 sentence explanation a non-technical municipal officer would understand.
3. Suggest one concrete action (e.g., bundle with nearby complaints, escalate per SLA, schedule routine repair).

If the provided context does not support a clear answer, say so rather than guessing.

Output your response strictly as JSON with the following keys:
- "priority"
- "rationale"
- "recommended_action"
"""

    return "\n".join([system_role, complaint_details, rag_data, instructions])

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

def call_llm(prompt: str, retry_for_json: bool = False, model_name: str = "llama3.2") -> dict:
    """
    Calls the local Ollama API with the structured prompt.
    Includes a JSON safety net: if the model fails to output parseable JSON, it retries once
    with a stricter instruction.
    """
    ollama_base_url = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
    url = f"{ollama_base_url}/api/generate"
    
    final_prompt = prompt
    if retry_for_json:
        logger.warning(f"Retrying LLM call with strict JSON enforcement for {model_name}...")
        final_prompt += "\n\nCRITICAL INSTRUCTION: Your previous response was not valid JSON. You MUST return ONLY a valid JSON object. Do not include any conversational text or markdown blocks."
        
    payload = {
        "model": model_name,
        "prompt": final_prompt,
        "format": "json",
        "stream": False
    }
    
    try:
        logger.info(f"Calling local Ollama LLM ({model_name})...")
        response = requests.post(url, json=payload, timeout=90.0)
        response.raise_for_status()
        
        content = response.json().get("response", "")
        
        try:
            return json.loads(content)
        except json.JSONDecodeError:
            logger.error(f"Failed to parse LLM response as JSON. Raw output: {content}")
            if not retry_for_json:
                return call_llm(prompt, retry_for_json=True, model_name=model_name)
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

def orchestrate(complaint: dict) -> dict:
    """
    Main orchestration function.
    """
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
        
    logger.info("Executing ML Scoring...")
    ml_result = score_complaint(complaint)
    
    logger.info("Executing RAG Retrieval...")
    rag_context = retrieve_context(complaint)
    
    logger.info("Building prompt...")
    prompt = build_prompt(complaint, ml_result, rag_context)
    
    if not COUNCIL_MODE_ENABLED:
        logger.info("Running Single LLM Mode...")
        llm_result = call_llm(prompt, model_name="llama3.2")
    else:
        logger.info("Running Multi-LLM Council Mode...")
        council_results = {}
        priorities = []
        actions = []
        rationales = []
        
        for model in COUNCIL_MODELS:
            res = call_llm(prompt, model_name=model)
            council_results[model] = res
            
            p = res.get("priority", "").lower()
            if p in ["low", "medium", "high"]:
                priorities.append(p)
                
            a = res.get("recommended_action", "").strip()
            if a: actions.append(a)
                
            r = res.get("rationale", "").strip()
            if r: rationales.append(r)
            
        priority_counter = Counter(priorities)
        if not priority_counter or priority_counter.most_common(1)[0][1] < 2:
            final_priority = "needs_review"
            final_rationale = "Council models completely disagreed on priority. Manual review required."
            final_action = "Manual review."
        else:
            final_priority = priority_counter.most_common(1)[0][0]
            
            action_counter = Counter(actions)
            final_action = action_counter.most_common(1)[0][0] if action_counter else "Manual review."
            
            if rationales:
                logger.info(f"Synthesizing {len(rationales)} rationales using {SYNTHESIZER_MODEL}...")
                synth_prompt = build_synthesis_prompt(rationales)
                synth_res = call_llm(synth_prompt, model_name=SYNTHESIZER_MODEL)
                final_rationale = synth_res.get("rationale", " ".join(rationales))
            else:
                final_rationale = "No rationale provided by models."

        llm_result = {
            "priority": final_priority,
            "rationale": final_rationale,
            "recommended_action": final_action
        }
        
        log_council_results(council_results, llm_result)

    return build_explanation_card(
        ml_result=ml_result,
        rag_context=rag_context,
        llm_result=llm_result
    )
