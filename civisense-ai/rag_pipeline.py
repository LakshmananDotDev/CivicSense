import json
import logging
import requests
import os
import sys
import time
import numpy as np
import pandas as pd
import chromadb
from chromadb import Documents, EmbeddingFunction, Embeddings
from chromadb.utils.embedding_functions import OllamaEmbeddingFunction
from dotenv import load_dotenv

logger = logging.getLogger(__name__)

OLLAMA_HOST = "http://localhost:11434"
MODEL_NAME = "nomic-embed-text"

# Squared-L2 distance with nomic-embed-text. On-topic matches measured 0.24-0.35
# (garbage -> Garbage SOP, pothole near school -> School Zone policy); unrelated
# policies sat at 0.40 and above.
POLICY_MAX_DISTANCE = 0.36
POLICY_MAX_GAP = 0.05
# Gemini cosine distance (python rag_pipeline.py --calibrate). Loose on purpose: on-topic matches sit at
# 0.24-0.36 and off-topic at 0.33+, so the LLM picks which candidates really apply (cited_policies).
GEMINI_POLICY_MAX_DISTANCE = float(os.getenv("GEMINI_POLICY_MAX_DISTANCE", "0.37"))
GEMINI_POLICY_MAX_GAP = float(os.getenv("GEMINI_POLICY_MAX_GAP", "0.06"))

def check_ollama():
    """
    Ensure Ollama is running and the required embedding model is pulled.
    """
    try:
        response = requests.get(f"{OLLAMA_HOST}/api/tags", timeout=5)
        response.raise_for_status()
        models = [m["name"] for m in response.json().get("models", [])]
        
        # Ollama often appends ':latest'
        if not any(MODEL_NAME in m for m in models):
            print(f"Error: Required model '{MODEL_NAME}' not found in Ollama.")
            print(f"Please run this command in your terminal:\n\n    ollama pull {MODEL_NAME}\n")
            sys.exit(1)
            
        print(f"Verified Ollama is running with {MODEL_NAME} available.")
    except requests.exceptions.RequestException as e:
        print(f"Error connecting to Ollama at {OLLAMA_HOST}: {e}")
        print("Please ensure the Ollama app is running locally.")
        sys.exit(1)

def chunk_text(text: str, chunk_size: int = 300, overlap: int = 50) -> list[str]:
    """
    Split text into overlapping word chunks.
    Overlap is critical because semantic meaning often crosses arbitrary word boundaries.
    An overlap ensures that a sentence split between chunk A and chunk B retains its 
    contextual meaning in at least one of the chunks, preventing "context loss" during retrieval.
    """
    words = text.split()
    chunks = []
    
    if not words:
        return []
        
    for i in range(0, len(words), chunk_size - overlap):
        chunk_words = words[i:i + chunk_size]
        chunks.append(" ".join(chunk_words))
        if i + chunk_size >= len(words):
            break
            
    return chunks

# --- Embedding provider ---
# "gemini": Google's hosted embeddings (free tier), nothing runs locally.
# "ollama": local nomic-embed-text.
# Default: gemini when GEMINI_API_KEY is set, otherwise ollama.
load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_EMBED_MODEL = os.getenv("GEMINI_EMBED_MODEL", "gemini-embedding-001")
EMBEDDING_PROVIDER = os.getenv("EMBEDDING_PROVIDER", "gemini" if GEMINI_API_KEY else "ollama").lower()


class GeminiEmbeddingFunction(EmbeddingFunction):
    """Chroma embedding function backed by the Gemini API (768-dim, unit-normalised)."""

    URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:batchEmbedContents"

    def __init__(self, api_key: str, model: str, task_type: str):
        self.api_key = api_key
        self.model = model
        self.task_type = task_type  # RETRIEVAL_DOCUMENT when indexing, RETRIEVAL_QUERY when searching

    def __call__(self, input: Documents) -> Embeddings:
        vectors = []
        for start in range(0, len(input), 100):  # API limit: 100 texts per batch
            batch = input[start:start + 100]
            body = {"requests": [{
                "model": f"models/{self.model}",
                "content": {"parts": [{"text": text}]},
                "taskType": self.task_type,
                "outputDimensionality": 768,
            } for text in batch]}
            for attempt in range(4):
                # Key goes in a header, never in the URL, so it stays out of logs.
                r = requests.post(self.URL.format(model=self.model), json=body, timeout=60,
                                  headers={"x-goog-api-key": self.api_key})
                if r.status_code == 429 and attempt < 3:
                    time.sleep(20 * (attempt + 1))  # free-tier per-minute limit
                    continue
                if r.status_code != 200:
                    raise RuntimeError(f"Gemini embeddings failed: HTTP {r.status_code} {r.text[:200]}")
                break
            for item in r.json()["embeddings"]:
                v = np.array(item["values"], dtype=float)
                vectors.append((v / (np.linalg.norm(v) or 1.0)).tolist())  # truncated dims are not pre-normalised
        return vectors


# Initialize ChromaDB client in persistent mode
chroma_client = chromadb.PersistentClient(path="./chroma_store")

if EMBEDDING_PROVIDER == "gemini":
    if not GEMINI_API_KEY:
        raise RuntimeError("EMBEDDING_PROVIDER=gemini but GEMINI_API_KEY is not set in civisense-ai/.env")
    # Separate collections: vectors from different models can't be mixed.
    _suffix = "_gemini"
    _space = {"hnsw:space": "cosine"}
    query_embedding_func = GeminiEmbeddingFunction(GEMINI_API_KEY, GEMINI_EMBED_MODEL, "RETRIEVAL_QUERY")
    index_embedding_func = GeminiEmbeddingFunction(GEMINI_API_KEY, GEMINI_EMBED_MODEL, "RETRIEVAL_DOCUMENT")
else:
    _suffix = ""
    _space = None
    query_embedding_func = index_embedding_func = OllamaEmbeddingFunction(
        url=f"{OLLAMA_HOST}/api/embeddings",
        model_name=MODEL_NAME
    )
logger.info("Embedding provider: %s", EMBEDDING_PROVIDER)

# Collections are opened without an embedding function; texts are embedded explicitly so
# indexing and searching can use the right task type.
policy_collection = chroma_client.get_or_create_collection(name="policy_docs" + _suffix, metadata=_space)
complaints_collection = chroma_client.get_or_create_collection(name="historical_complaints" + _suffix, metadata=_space)

def index_policy_documents():
    print("Indexing Policy Documents...")
    with open("policy_documents.json", "r") as f:
        policies = json.load(f)
        
    documents = []
    metadatas = []
    ids = []
    
    for i, policy in enumerate(policies):
        # We chunk the policy content to ensure retrieval pulls precise rules
        chunks = chunk_text(policy["content"])
        
        for j, chunk in enumerate(chunks):
            # Combine title and chunk for better semantic matching
            full_text = f"Title: {policy['title']}\n\n{chunk}"
            
            documents.append(full_text)
            metadatas.append({
                "doc_id": f"policy_{i}",
                "ward_name": policy["ward_name"] if policy["ward_name"] else "CITY_WIDE"
            })
            ids.append(f"policy_{i}_chunk_{j}")
            
    if documents:
        policy_collection.upsert(
            documents=documents,
            embeddings=index_embedding_func(documents),
            metadatas=metadatas,
            ids=ids
        )
    print(f"Indexed {len(documents)} policy chunks.")

def index_historical_complaints():
    print("Indexing Historical Complaints...")
    try:
        df = pd.read_csv("synthetic_complaints.csv")
    except FileNotFoundError:
        print("synthetic_complaints.csv not found. Run generate_synthetic_data.py first.")
        return
        
    # We only want to index resolved complaints as historical context
    # Let's synthesize a resolution time for these
    np.random.seed(42)
    
    documents = []
    metadatas = []
    ids = []
    
    for i, row in df.iterrows():
        # Synthesize a resolution time (e.g. HIGH priority gets resolved faster usually, but varies)
        if row['ground_truth_priority'] == 'HIGH':
            res_time = int(np.random.normal(2, 1))
        elif row['ground_truth_priority'] == 'MEDIUM':
            res_time = int(np.random.normal(5, 2))
        else:
            res_time = int(np.random.normal(10, 4))
            
        res_time = max(1, res_time) # Minimum 1 day
        
        # The document text is what the semantic search compares against
        doc_text = f"Category: {row['category']}. Description: {row['description']}"
        
        documents.append(doc_text)
        metadatas.append({
            "ward_name": row['ward_name'],
            "category": row['category'],
            "resolution_time_days": res_time
        })
        ids.append(f"historical_{i}")
        
    if documents:
        # ChromaDB batches automatically, but doing it in chunks is safer for large datasets
        batch_size = 200
        for i in range(0, len(documents), batch_size):
            complaints_collection.upsert(
                documents=documents[i:i+batch_size],
                embeddings=index_embedding_func(documents[i:i+batch_size]),
                metadatas=metadatas[i:i+batch_size],
                ids=ids[i:i+batch_size]
            )
            print(f"Indexed batch {i//batch_size + 1}")
            
    print(f"Indexed {len(documents)} historical complaints total.")

_index_checked = False


def ensure_indexed():
    """Builds empty collections on first use, e.g. right after switching to Gemini embeddings."""
    global _index_checked
    if _index_checked:
        return
    if policy_collection.count() == 0:
        logger.warning("Policy index is empty; building it now (one-time).")
        index_policy_documents()
    if complaints_collection.count() == 0:
        logger.warning("Historical complaint index is empty; building it now (one-time, ~1 minute).")
        index_historical_complaints()
    _index_checked = True


def retrieve_context(complaint: dict) -> dict:
    """
    Retrieves the most relevant policy documents and historical precedents from ChromaDB.
    """
    ensure_indexed()
    logger.info("Retrieving context from ChromaDB...")
    
    ollama_base_url = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
    url = f"{ollama_base_url}/api/embed"
    ward = complaint.get('ward_name', '')
    query_text = f"{complaint.get('category', '')} in {ward}: {complaint.get('description', '')}"
    
    # 1. Retrieve Policies
    # We want policies specific to the ward OR city-wide policies
    query_embedding = query_embedding_func([query_text])
    policy_results = policy_collection.query(
        query_embeddings=query_embedding,
        n_results=3,
        where={"$or": [{"ward_name": ward}, {"ward_name": "CITY_WIDE"}]},
        include=["documents", "distances"]
    )

    # The top 3 always come back, however poor the match, so an escaped tiger used to
    # "cite" the water leakage SLA. Keep only close matches, and only those near the best.
    relevant_policies = []
    if policy_results['documents'] and policy_results['documents'][0]:
        docs = policy_results['documents'][0]
        dists = policy_results['distances'][0]
        best = min(dists)
        max_dist, max_gap = ((GEMINI_POLICY_MAX_DISTANCE, GEMINI_POLICY_MAX_GAP) if EMBEDDING_PROVIDER == "gemini"
                             else (POLICY_MAX_DISTANCE, POLICY_MAX_GAP))
        relevant_policies = [
            doc for doc, dist in zip(docs, dists)
            if dist <= max_dist and dist - best <= max_gap
        ]
        logger.info("Policy distances: %s -> kept %d", [round(d, 3) for d in dists], len(relevant_policies))
    
    # 2. Retrieve Historical Complaints
    # We want similar complaints specifically from the same ward for local context
    history_results = complaints_collection.query(
        query_embeddings=query_embedding,
        n_results=3,
        where={"ward_name": ward}
    )
    
    similar_past_complaints = []
    if history_results['documents'] and history_results['metadatas']:
        docs = history_results['documents'][0]
        metas = history_results['metadatas'][0]
        
        for doc, meta in zip(docs, metas):
            similar_past_complaints.append({
                "description": doc,
                "resolution_time_days": meta["resolution_time_days"],
                "ward": meta["ward_name"]
            })
            
    return {
        "relevant_policies": relevant_policies,
        "similar_past_complaints": similar_past_complaints
    }

CALIBRATION_QUERIES = [
    ("WATER_LEAKAGE", "Anna Nagar", "Pipe broken, water entering nearby houses.", "City-Wide Water Leakage SLA"),
    ("POTHOLE", "Velachery", "Multiple potholes near the school zone, children are tripping.", "School Zone Prioritization Policy"),
    ("GARBAGE", "T Nagar", "Garbage not collected for 3 days, very bad smell.", "Garbage Clearance Standard Operating Procedure"),
    ("OTHER", "Anna Nagar", "Park swings broken and grass overgrown", "Anna Nagar Park and Recreation Maintenance"),
    ("STREETLIGHT", "T Nagar", "Streetlights on the main road off for a week", "T Nagar Commercial Zone Traffic SLA"),
    ("OTHER", "Anna Nagar", "A tiger escaped from the zoo is sighted near the market", None),
    ("OTHER", "Adyar", "Strong smell of gas near the apartment block", None),
]


def calibrate():
    """Prints distances for known on-topic / off-topic queries, to pick the policy cutoff."""
    for cat, ward, desc, expected in CALIBRATION_QUERIES:
        q = f"{cat} in {ward}: {desc}"
        r = policy_collection.query(query_embeddings=query_embedding_func([q]), n_results=7,
                                    include=["documents", "distances"])
        print(f"\n{desc[:60]}  (expected: {expected or 'none'})")
        for doc, dist in zip(r["documents"][0], r["distances"][0]):
            title = doc.splitlines()[0].replace("Title: ", "")
            print(f"  {dist:.3f} {'*' if title == expected else ' '} {title}")


if __name__ == "__main__":
    if EMBEDDING_PROVIDER == "ollama":
        check_ollama()
    if "--calibrate" in sys.argv:
        calibrate()
        sys.exit(0)

    # The collections start empty, which leaves every answer without policy citations.
    # Build them once (safe to re-run, it upserts by stable ids).
    if "--index" in sys.argv:
        index_policy_documents()
        index_historical_complaints()
    elif "--index-policies" in sys.argv:
        index_policy_documents()
    elif "--index-history" in sys.argv:
        index_historical_complaints()
    else:
        print("Nothing to do. Pass --index (both), --index-policies or --index-history to build the collections.")
