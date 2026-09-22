import json
import logging
import requests
import os
import sys
import numpy as np
import chromadb
from chromadb.utils.embedding_functions import OllamaEmbeddingFunction

logger = logging.getLogger(__name__)

OLLAMA_HOST = "http://localhost:11434"
MODEL_NAME = "nomic-embed-text"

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

# Initialize ChromaDB client in persistent mode
chroma_client = chromadb.PersistentClient(path="./chroma_store")

# Configure the embedding function to use local Ollama
embedding_func = OllamaEmbeddingFunction(
    url=f"{OLLAMA_HOST}/api/embeddings",
    model_name=MODEL_NAME
)

# Get or create collections
policy_collection = chroma_client.get_or_create_collection(
    name="policy_docs", 
    embedding_function=embedding_func
)

complaints_collection = chroma_client.get_or_create_collection(
    name="historical_complaints", 
    embedding_function=embedding_func
)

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
                metadatas=metadatas[i:i+batch_size],
                ids=ids[i:i+batch_size]
            )
            print(f"Indexed batch {i//batch_size + 1}")
            
    print(f"Indexed {len(documents)} historical complaints total.")

def retrieve_context(complaint: dict) -> dict:
    """
    Retrieves the most relevant policy documents and historical precedents from ChromaDB.
    """
    logger.info("Retrieving context from ChromaDB...")
    
    ollama_base_url = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
    url = f"{ollama_base_url}/api/embed"
    ward = complaint.get('ward_name', '')
    query_text = f"{complaint.get('category', '')} in {ward}: {complaint.get('description', '')}"
    
    # 1. Retrieve Policies
    # We want policies specific to the ward OR city-wide policies
    policy_results = policy_collection.query(
        query_texts=[query_text],
        n_results=3,
        where={"$or": [{"ward_name": ward}, {"ward_name": "CITY_WIDE"}]}
    )
    
    relevant_policies = policy_results['documents'][0] if policy_results['documents'] else []
    
    # 2. Retrieve Historical Complaints
    # We want similar complaints specifically from the same ward for local context
    history_results = complaints_collection.query(
        query_texts=[query_text],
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

if __name__ == "__main__":
    check_ollama()
    # To re-index, uncomment these:
    # index_policy_documents()
    # index_historical_complaints()
    pass
