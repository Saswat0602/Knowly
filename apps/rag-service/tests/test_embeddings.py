import chromadb
from app.schemas.rag import ChunkItem, ChunkMetadata
from app.services.chroma_service import ChromaService
from app.services.embedding_service import embedding_service, resolve_collection_name


def test_dimension_aware_collection_naming():
    kb_id = "11111111-2222-3333-4444-555555555555"
    assert (
        resolve_collection_name(kb_id, "local", 384)
        == "kb_11111111_2222_3333_4444_555555555555"
    )
    assert (
        resolve_collection_name(kb_id, "openai", 1536)
        == "kb_11111111_2222_3333_4444_555555555555_openai_1536"
    )
    assert (
        resolve_collection_name(kb_id, "ollama", 768)
        == "kb_11111111_2222_3333_4444_555555555555_ollama_768"
    )


def test_chroma_service_isolates_pluggable_dimensions(monkeypatch):
    service = ChromaService()
    service.client = chromadb.Client()

    def fake_embed(texts, embedding_provider="local", **_kwargs):
        dims = 1536 if embedding_provider == "openai" else 384
        return [[0.01 * (i + 1)] * dims for i in range(len(texts))]

    monkeypatch.setattr(embedding_service, "embed_texts", fake_embed)

    kb_id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
    chunks = [
        ChunkItem(
            content="OpenAI high-dimensional RAG vector isolation.",
            metadata=ChunkMetadata(
                chunk_index=0,
                page_number=1,
                token_count=7,
                document_id="doc-openai-1",
                knowledge_base_id=kb_id,
            ),
        )
    ]

    vecs = service.add_chunks(
        knowledge_base_id=kb_id,
        chunks=chunks,
        embedding_provider="openai",
        embedding_model="text-embedding-3-small",
        embedding_dimensions=1536,
    )
    assert len(vecs) == 1
    assert len(vecs[0]) == 1536

    hits = service.query(
        knowledge_base_id=kb_id,
        query_text="RAG isolation",
        top_k=3,
        embedding_provider="openai",
        embedding_model="text-embedding-3-small",
        embedding_dimensions=1536,
    )
    assert len(hits) == 1
    assert hits[0]["metadata"]["document_id"] == "doc-openai-1"

