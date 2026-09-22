# CiviSense
A civic-tech research prototype designed to prioritize municipal infrastructure complaints using Explainable AI.

## Quick Start (Docker)

To run the entire CiviSense stack (Database, Backend, Frontend, and AI Service), simply use the provided `docker-compose.yml`.

> **Note:** The AI service relies on your host machine's native Ollama instance for local GPU inference. Ensure Ollama is running (`http://localhost:11434`) and that you have pulled `llama3.2`, `phi3:mini`, `qwen2.5:3b`, and `nomic-embed-text`.

```bash
# Build and start all services in detached mode
docker compose up --build -d
```

### Port Mappings

Once running, the services will be available at the following ports on your host machine:

| Service | Port | Local URL |
| :--- | :--- | :--- |
| **React Frontend** | `5173` | `http://localhost:5173` |
| **Spring Boot Backend** | `8080` | `http://localhost:8080` |
| **FastAPI AI Microservice** | `8001` | `http://localhost:8001` |
| **PostgreSQL Database** | `5432` | `localhost:5432` |

To view the logs of a specific service:
```bash
docker compose logs -f backend
```

To stop all services:
```bash
docker compose down
```
