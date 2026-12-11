import chromadb
from typing import List, Dict, Any, Optional
from app.core.config import settings
from app.schemas.rag import ChunkItem
from app.services.embedding_service import embedding_service, resolve_collection_name


class ChromaService:
    def __init__(self):
        try:
            self.client = chromadb.HttpClient(
                host=settings.CHROMA_HOST,
                port=settings.CHROMA_PORT,
            )
        except Exception:
            # Fallback to in-memory client if Chroma server isn't up yet
            self.client = chromadb.Client()

    def embed_texts(
        self,
        texts: List[str],
        embedding_provider: str = "local",
        embedding_model: str = "all-MiniLM-L6-v2",
        api_key: Optional[str] = None,
        base_url: Optional[str] = None,
    ) -> List[List[float]]:
        return embedding_service.embed_texts(
            texts=texts,
            embedding_provider=embedding_provider,
            embedding_model=embedding_model,
            api_key=api_key,
            base_url=base_url,
        )

    def get_collection(
        self,
        knowledge_base_id: str,
        embedding_provider: str = "local",
        embedding_model: str = "all-MiniLM-L6-v2",
        embedding_dimensions: int = 384,
    ):
        dims = embedding_service.resolve_dimensions(
            embedding_provider=embedding_provider,
            embedding_model=embedding_model,
            explicit_dimensions=embedding_dimensions,
        )
        collection_name = resolve_collection_name(knowledge_base_id, embedding_provider, dims)
        return self.client.get_or_create_collection(
            name=collection_name,
            metadata={
                "knowledge_base_id": knowledge_base_id,
                "embedding_provider": embedding_provider,
                "embedding_model": embedding_model,
                "embedding_dimensions": dims,
                "hnsw:space": "cosine",
            },
        )

    def add_chunks(
        self,
        knowledge_base_id: str,
        chunks: List[ChunkItem],
        embedding_provider: str = "local",
        embedding_model: str = "all-MiniLM-L6-v2",
        embedding_dimensions: int = 384,
        api_key: Optional[str] = None,
        base_url: Optional[str] = None,
    ) -> List[List[float]]:
        if not chunks:
            return []

        texts_to_embed = [c.embedding_text or c.content for c in chunks]
        embeddings = self.embed_texts(
            texts_to_embed,
            embedding_provider=embedding_provider,
            embedding_model=embedding_model,
            api_key=api_key,
            base_url=base_url,
        )
        actual_dims = len(embeddings[0]) if embeddings else embedding_dimensions
        collection = self.get_collection(
            knowledge_base_id=knowledge_base_id,
            embedding_provider=embedding_provider,
            embedding_model=embedding_model,
            embedding_dimensions=actual_dims,
        )

        ids = [f"{c.metadata.document_id}_chunk_{c.metadata.chunk_index}" for c in chunks]
        documents = [c.content for c in chunks]
        metadatas = [
            {
                "document_id": c.metadata.document_id,
                "knowledge_base_id": c.metadata.knowledge_base_id,
                "chunk_index": c.metadata.chunk_index,
                "page_number": c.metadata.page_number or 0,
                "token_count": c.metadata.token_count,
                "heading_path": " > ".join(c.metadata.heading_path),
                "parent_content": (c.metadata.parent_content or "")[:1800],
            }
            for c in chunks
        ]

        collection.upsert(
            ids=ids,
            documents=documents,
            embeddings=embeddings,
            metadatas=metadatas,
        )
        return embeddings

    def _list_kb_collection_names(self, knowledge_base_id: str) -> List[str]:
        prefix = f"kb_{knowledge_base_id.replace('-', '_')}"
        try:
            collections = self.client.list_collections()
            names: List[str] = []
            for col in collections:
                col_name = col if isinstance(col, str) else getattr(col, "name", "")
                if col_name == prefix or col_name.startswith(f"{prefix}_"):
                    names.append(col_name)
            return names or [prefix]
        except Exception:
            return [prefix]

    def delete_document_chunks(self, knowledge_base_id: str, document_id: str) -> int:
        """Delete all indexed vector chunks belonging to a document across KB collections."""
        total_deleted = 0
        for col_name in self._list_kb_collection_names(knowledge_base_id):
            try:
                collection = self.client.get_collection(name=col_name)
                existing = collection.get(where={"document_id": document_id}, include=[])
                existing_ids = existing.get("ids") or []
                if existing_ids:
                    collection.delete(where={"document_id": document_id})
                    total_deleted += len(existing_ids)
            except Exception:
                continue
        return total_deleted

    def delete_collection(self, knowledge_base_id: str) -> bool:
        """Delete all ChromaDB collections belonging to a Knowledge Base."""
        deleted_any = False
        for col_name in self._list_kb_collection_names(knowledge_base_id):
            try:
                self.client.delete_collection(name=col_name)
                deleted_any = True
            except Exception:
                continue
        return deleted_any

    def query(
        self,
        knowledge_base_id: str,
        query_text: str,
        top_k: int = 5,
        document_ids: Optional[List[str]] = None,
        embedding_provider: str = "local",
        embedding_model: str = "all-MiniLM-L6-v2",
        embedding_dimensions: int = 384,
        api_key: Optional[str] = None,
        base_url: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        collection = self.get_collection(
            knowledge_base_id=knowledge_base_id,
            embedding_provider=embedding_provider,
            embedding_model=embedding_model,
            embedding_dimensions=embedding_dimensions,
        )
        count = collection.count()
        if count == 0:
            return []

        query_vectors = self.embed_texts(
            [query_text],
            embedding_provider=embedding_provider,
            embedding_model=embedding_model,
            api_key=api_key,
            base_url=base_url,
        )
        if not query_vectors:
            return []

        n_results = max(1, min(top_k, count))
        where_filter = (
            {"document_id": {"$in": document_ids}}
            if document_ids and len(document_ids) > 0
            else None
        )
        results = collection.query(
            query_embeddings=query_vectors,
            n_results=n_results,
            where=where_filter,
            include=["documents", "metadatas", "distances"],
        )

        formatted = []
        if results and results.get("ids") and len(results["ids"]) > 0:
            ids = results["ids"][0]
            docs = results["documents"][0] if results.get("documents") else []
            metas = results["metadatas"][0] if results.get("metadatas") else []
            distances = results["distances"][0] if results.get("distances") else []

            for i in range(len(ids)):
                dist = distances[i] if i < len(distances) else 0.0
                score = round(max(0.0, 1.0 - dist), 4)
                formatted.append({
                    "id": ids[i],
                    "content": docs[i] if i < len(docs) else "",
                    "metadata": metas[i] if i < len(metas) else {},
                    "score": score,
                })
        return formatted


chroma_service = ChromaService()
