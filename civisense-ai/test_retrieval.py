from rag_pipeline import retrieve_context, index_policy_documents, index_historical_complaints, check_ollama
import json

def run_tests():
    # 1. First ensure ollama is running
    check_ollama()
    
    # 2. Index the documents (uncomment if running for the first time)
    print("Indexing documents for test...")
    index_policy_documents()
    index_historical_complaints()
    
    # 3. Test Cases
    tests = [
        {
            "case_name": "Velachery Flooding",
            "complaint": {
                "category": "WATER_LEAKAGE",
                "ward_name": "Velachery",
                "description": "Mazhai thanni thengi flooding ayiduchu, storm water drain is fully blocked. We need immediate help."
            }
        },
        {
            "case_name": "School Zone Pothole",
            "complaint": {
                "category": "POTHOLE",
                "ward_name": "Anna Nagar",
                "description": "Periya pothole in front of the primary school gate. Children are falling down."
            }
        },
        {
            "case_name": "T Nagar Streetlight",
            "complaint": {
                "category": "STREETLIGHT",
                "ward_name": "T Nagar",
                "description": "Main shopping street is completely dark, streetlight eriyala since two days."
            }
        }
    ]
    
    print("\n" + "="*50)
    print("RUNNING RAG RETRIEVAL SANITY TESTS")
    print("="*50)
    
    for test in tests:
        print(f"\n--- TEST CASE: {test['case_name']} ---")
        print(f"Complaint: [{test['complaint']['ward_name']}] {test['complaint']['category']} - {test['complaint']['description']}")
        
        result = retrieve_context(test['complaint'])
        
        print("\nRelevant Policies Found:")
        if not result["relevant_policies"]:
            print("  None")
        for i, policy in enumerate(result["relevant_policies"]):
            # Extract just the first bit of the text for clean output
            preview = policy[:100] + "..." if len(policy) > 100 else policy
            print(f"  {i+1}. {preview}")
            
        print("\nSimilar Past Complaints Found:")
        if not result["similar_past_complaints"]:
            print("  None")
        for i, comp in enumerate(result["similar_past_complaints"]):
            print(f"  {i+1}. (Ward: {comp['ward']}, Res: {comp['resolution_time_days']}d) {comp['description']}")

if __name__ == "__main__":
    run_tests()
