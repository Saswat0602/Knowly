from __future__ import annotations

import logging
import os
from typing import List, Optional

import httpx
from chromadb.utils import embedding_functions

logger = logging.getLogger(__name__)

MODEL_DEFAULT_DIMENSIONS: dict[str, int] = {
    "all-MiniLM-L6-v2": 384,
    "text-embedding-3-small": 1536,
    "text-embedding-3-large": 3072,
    "nomic-embed-text": 768,
    "mxbai-embed-large": 1024,
}


def resolve_collection_name(
    knowledge_base_id: str,
    embedding_provider: str = "local",
    dimensions: int = 384,
) -> str:
    """
    Preserves `kb_<id>` for default 384-dim local embeddings so existing collections stay intact,
    and isolates alternative providers/dimensions into `<provider>_<dims>` collections.
    """
    clean_kb = knowledge_base_id.replace("-", "_")
    provider = (embedding_provider or "local").strip().lower()
    if provider == "local" and dimensions == 384:
        return f"kb_{clean_kb}"
    safe_provider = "".join(c if c.isalnum() else "_" for c in provider).strip("_") or "custom"
    return f"kb_{clean_kb}_{safe_provider}_{dimensions}"


class PluggableEmbeddingService:
    """
    Python embedding router supporting:
    - local: all-MiniLM-L6-v2 ONNX (384 dims)
    - openai: text-embedding-3-small / text-embedding-3-large
    - ollama: nomic-embed-text / mxbai-embed-large via local Ollama HTTP API
    """

    def __init__(self) -> None:
        self._local_fn = None

    def _get_local_fn(self):
        if self._local_fn is None:
            self._local_fn = embedding_functions.DefaultEmbeddingFunction()
        return self._local_fn

    def resolve_dimensions(
        self,
        embedding_provider: str = "local",
        embedding_model: str = "all-MiniLM-L6-v2",
        explicit_dimensions: Optional[int] = None,
    ) -> int:
        if explicit_dimensions and explicit_dimensions > 0:
            return explicit_dimensions
        if embedding_model in MODEL_DEFAULT_DIMENSIONS:
            return MODEL_DEFAULT_DIMENSIONS[embedding_model]
        provider = (embedding_provider or "local").lower()
        if provider == "openai":
            return 1536
        if provider == "ollama":
            return 768
        return 384

    def embed_texts(
        self,
        texts: List[str],
        embedding_provider: str = "local",
        embedding_model: str = "all-MiniLM-L6-v2",
        api_key: Optional[str] = None,
        base_url: Optional[str] = None,
    ) -> List[List[float]]:
        if not texts:
            return []

        provider = (embedding_provider or "local").strip().lower()

        if provider == "openai":
            from openai import OpenAI

            effective_key = (api_key or os.getenv("OPENAI_API_KEY") or "").strip()
            if not effective_key:
                raise ValueError(
                    "OpenAI embedding provider requires an API key (request api_key or OPENAI_API_KEY)."
                )
            client = OpenAI(
                api_key=effective_key,
                base_url=base_url.strip() if base_url and base_url.strip() else None,
            )
            model = embedding_model or "text-embedding-3-small"
            resp = client.embeddings.create(model=model, input=texts)
            return [[float(x) for x in item.embedding] for item in resp.data]

        if provider == "ollama":
            endpoint = (base_url or os.getenv("OLLAMA_BASE_URL") or "http://localhost:11434").rstrip("/")
            model = embedding_model or "nomic-embed-text"
            with httpx.Client(timeout=30.0) as client:
                resp = client.post(
                    f"{endpoint}/api/embed",
                    json={"model": model, "input": texts},
                )
                resp.raise_for_status()
                payload = resp.json()
                embeddings = payload.get("embeddings") or []
                return [[float(x) for x in vec] for vec in embeddings]

        raw_embeddings = self._get_local_fn()(texts)
        return [[float(x) for x in vec] for vec in raw_embeddings]


embedding_service = PluggableEmbeddingService()

