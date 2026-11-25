import chromadb
from typing import List, Dict, Any, Optional
from app.core.config import settings
from app.schemas.rag import ChunkItem

class ChromaService:
    def __init__(self):
        try:
            self.client = chromadb.HttpClient(
                host=settings.CHROMA_HOST,
                port=settings.CHROMA_PORT
            )
        except Exception:
            # Fallback to in-memory client if Chroma server isn't up yet
            self.client = chromadb.Client()

    def get_collection(self, knowledge_base_id: str):
        collection_name = f"kb_{knowledge_base_id.replace('-', '_')}"
        return self.client.get_or_create_collection(
            name=collection_name,
            metadata={"knowledge_base_id": knowledge_base_id, "hnsw:space": "cosine"}
        )

    def add_chunks(self, knowledge_base_id: str, chunks: List[ChunkItem]):
        if not chunks:
            return

        collection = self.get_collection(knowledge_base_id)
        ids = [f"{c.metadata.document_id}_chunk_{c.metadata.chunk_index}" for c in chunks]
        documents = [c.content for c in chunks]
        metadatas = [
            {
                "document_id": c.metadata.document_id,
                "knowledge_base_id": c.metadata.knowledge_base_id,
                "chunk_index": c.metadata.chunk_index,
                "page_number": c.metadata.page_number or 0,
                "token_count": c.metadata.token_count,
            }
            for c in chunks
        ]

        collection.upsert(
            ids=ids,
            documents=documents,
            metadatas=metadatas
        )

    def delete_document_chunks(self, knowledge_base_id: str, document_id: str) -> int:
        """Delete all indexed vector chunks belonging to a document from ChromaDB."""
        collection_name = f"kb_{knowledge_base_id.replace('-', '_')}"
        try:
            collection = self.client.get_collection(name=collection_name)
        except Exception:
            # Collection does not exist yet (e.g., document failed before indexing)
            return 0

        existing = collection.get(where={"document_id": document_id}, include=[])
        existing_ids = existing.get("ids") or []
        if not existing_ids:
            return 0

        collection.delete(where={"document_id": document_id})
        return len(existing_ids)

    def query(self, knowledge_base_id: str, query_text: str, top_k: int = 5) -> List[Dict[str, Any]]:
        collection = self.get_collection(knowledge_base_id)
        count = collection.count()
        if count == 0:
            return []

        n_results = max(1, min(top_k, count))
        results = collection.query(
            query_texts=[query_text],
            n_results=n_results,
            include=["documents", "metadatas", "distances"]
        )

        formatted = []
        if results and results.get("ids") and len(results["ids"]) > 0:
            ids = results["ids"][0]
            docs = results["documents"][0] if results.get("documents") else []
            metas = results["metadatas"][0] if results.get("metadatas") else []
            distances = results["distances"][0] if results.get("distances") else []

            for i in range(len(ids)):
                # Cosine distance to similarity: 1 - distance
                dist = distances[i] if i < len(distances) else 0.0
                score = round(max(0.0, 1.0 - dist), 4)
                formatted.append({
                    "id": ids[i],
                    "content": docs[i] if i < len(docs) else "",
                    "metadata": metas[i] if i < len(metas) else {},
                    "score": score
                })
        return formatted

chroma_service = ChromaService()

