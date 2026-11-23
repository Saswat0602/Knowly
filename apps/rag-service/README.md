# Knowly — Python RAG & Vector Service

FastAPI-based RAG processing microservice for document text extraction (PDF, DOCX, TXT), intelligent chunking, and ChromaDB vector indexing.

---

## 🚀 Running the Python RAG Service

### 1. Create and Activate a Virtual Environment
```bash
cd apps/rag-service
python3 -m venv .venv
source .venv/bin/activate
```

### 2. Install Dependencies
```bash
pip install -r requirements.txt
```

### 3. Start ChromaDB Container
Make sure ChromaDB is running from the root directory:
```bash
pnpm docker:up
```

### 4. Run the FastAPI Server
```bash
uvicorn app.main:app --host 0.0.0.0 --port 8001 --reload
```

- **Interactive Swagger Docs**: [http://localhost:8001/docs](http://localhost:8001/docs)
- **Health Endpoint**: [http://localhost:8001/api/v1/health](http://localhost:8001/api/v1/health)

