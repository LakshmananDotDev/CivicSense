from fastapi import FastAPI
from pydantic import BaseModel, Field
from typing import List, Optional
import logging

from llm_orchestrator import orchestrate

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Initialize FastAPI without CORS, as this is strictly internal server-to-server communication.
app = FastAPI(
    title="CiviSense AI Microservice",
    description="Stateless computation service for civic complaint prioritization and explainability.",
    version="1.0.0"
)

# --- Pydantic Data Contracts ---

class ScoreRequest(BaseModel):
    category: str = Field(..., description="The category of the complaint (e.g., POTHOLE)")
    description: str = Field(..., description="The full text description of the complaint")
    ward_name: str = Field(..., description="Name of the ward")
    ward_population_density: float = Field(..., description="Population density of the ward")
    ward_vulnerability_score: float = Field(..., description="Vulnerability score of the ward (0-1)")
    ward_school_count: int = Field(..., description="Number of schools in the ward")
    ward_hospital_count: int = Field(..., description="Number of hospitals in the ward")
    repeat_count: int = Field(..., description="Number of times this issue was repeated")
    days_since_reported: int = Field(..., description="Days since the first report of this issue")

class ShapFeature(BaseModel):
    feature: str
    value: float
    shap_contribution: float

class CouncilVote(BaseModel):
    model: str
    priority: str

class ScoreResponse(BaseModel):
    impact_score: int
    priority_label: str
    shap_features: List[ShapFeature]
    llm_rationale: str
    recommended_action: str
    policy_citations: List[str]
    confidence_note: Optional[str] = None
    estimated_crew_hours: Optional[float] = None
    resources_needed: Optional[str] = None
    council_votes: Optional[List[CouncilVote]] = None


# --- Endpoints ---

@app.get("/health", tags=["Monitoring"])
def health_check():
    """
    Called by Spring Boot on startup/regular intervals to ensure the AI service is alive.
    """
    return {"status": "up"}

@app.post("/score-and-explain", response_model=ScoreResponse, tags=["Scoring"])
def score_and_explain(request: ScoreRequest):
    """
    Main entry point for Spring Boot to score a complaint.
    
    EXPECTED LATENCY:
    Because this endpoint chains ML prediction, vector database retrieval, and a synchronous 
    call to an external LLM (local Ollama llama3.2), the expected p95 latency is ~15-45 seconds 
    depending on the local hardware (e.g. RTX 3050). 
    The calling service (Spring Boot RestTemplate/WebClient) should configure its read timeout 
    to at least 60 seconds to accommodate local inference times.
    """
    # Convert Pydantic model to dict for internal module compatibility
    complaint_dict = request.model_dump()
    
    try:
        # Call the orchestration layer which handles ML + RAG + LLM + Assembly
        result = orchestrate(complaint_dict)
        return ScoreResponse(**result)
        
    except Exception as e:
        logger.error(f"Critical failure during score_and_explain: {e}")
        # Do not return a 500 error to Spring Boot. 
        # Treat an AI failure as a valid business outcome ("AI couldn't decide").
        return ScoreResponse(
            impact_score=0,
            priority_label="NEEDS_REVIEW",
            shap_features=[],
            llm_rationale="The system encountered a fatal error while trying to process the request.",
            recommended_action="Officer must review manually.",
            policy_citations=[],
            confidence_note=str(e)
        )
