import base64
from fastapi import APIRouter, HTTPException
from app.schemas.rag import (
    DocumentProcessRequest,
    DocumentProcessResponse,
    SearchQuery,
    SearchResponse,
    SearchResultItem,
    EmbedRequest,
    EmbedResponse,
    RerankRequest,
    RerankResponse,
    RerankResultItem,
    ExtractUrlRequest,
    ExtractUrlResponse,
    ExtractedWebPage,
)
from app.services.extractor import DocumentExtractor
from app.services.web_extractor import extract_sitemap_urls, fetch_url_as_markdown
from app.services.chunker import TextChunker
from app.services.chroma_service import chroma_service
from app.services.reranker_service import reranker_service

router = APIRouter()

@router.get("/health")
async def health_check():
    return {
        "status": "ok",
        "service": "knowly-rag-service",
        "chroma_connected": True
    }

@router.post("/process-document", response_model=DocumentProcessResponse)
async def process_document(request: DocumentProcessRequest):
    """
    Full pipeline: Extract raw file bytes -> Intelligent Chunking -> ChromaDB Storage.
    """
    if not request.file_bytes_base64:
        raise HTTPException(status_code=400, detail="file_bytes_base64 is required")

    try:
        raw_bytes = base64.b64decode(request.file_bytes_base64)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid base64 payload: {str(e)}")

    # Step 1: Extraction
    pages = DocumentExtractor.extract(raw_bytes, request.format)

    # Step 2: Heading-Aware Contextual Chunking
    chunker = TextChunker(chunk_size=request.chunk_size, chunk_overlap=request.chunk_overlap)
    doc_title = request.document_title or request.filename
    all_chunks = []
    chunk_counter = 0

    for page_num, text in pages:
        chunks = chunker.split(
            text=text,
            document_id=request.document_id,
            knowledge_base_id=request.knowledge_base_id,
            page_number=page_num,
            start_chunk_idx=chunk_counter,
            document_title=doc_title,
        )
        all_chunks.extend(chunks)
        chunk_counter += len(chunks)

    # Step 3: Index into ChromaDB and attach 384-dim embeddings for pgvector sync
    embeddings = chroma_service.add_chunks(request.knowledge_base_id, all_chunks)
    for idx, chunk in enumerate(all_chunks):
        if idx < len(embeddings):
            chunk.embedding = embeddings[idx]

    total_tokens = sum(c.metadata.token_count for c in all_chunks)
    collection_name = f"kb_{request.knowledge_base_id.replace('-', '_')}"

    return DocumentProcessResponse(
        document_id=request.document_id,
        knowledge_base_id=request.knowledge_base_id,
        status="INDEXED",
        chunk_count=len(all_chunks),
        total_tokens=total_tokens,
        collection_name=collection_name,
        chunks=all_chunks,
    )

@router.post("/embed", response_model=EmbedResponse)
async def embed_texts(request: EmbedRequest):
    """Generate 384-dim embeddings using the local sentence-transformer model."""
    embeddings = chroma_service.embed_texts(request.texts)
    dimensions = len(embeddings[0]) if embeddings else 384
    return EmbedResponse(embeddings=embeddings, dimensions=dimensions)

@router.post("/search", response_model=SearchResponse)
async def search_vectors(query: SearchQuery):
    """Semantic vector search against ChromaDB collection."""
    results = chroma_service.query(
        knowledge_base_id=query.knowledge_base_id,
        query_text=query.query,
        top_k=query.top_k,
        document_ids=query.document_ids,
    )

    items = [
        SearchResultItem(
            id=r["id"],
            content=r["content"],
            score=r["score"],
            metadata=r["metadata"]
        )
        for r in results
    ]

    return SearchResponse(
        query=query.query,
        knowledge_base_id=query.knowledge_base_id,
        results=items
    )


@router.post("/rerank", response_model=RerankResponse)
async def rerank_chunks(request: RerankRequest):
    """Cross-encoder neural reranking of retrieved chunks."""
    ranked = reranker_service.rerank(
        query=request.query,
        documents=[d.model_dump() for d in request.documents],
        top_n=request.top_n,
    )
    return RerankResponse(
        results=[RerankResultItem(id=r["id"], score=r["score"]) for r in ranked]
    )


@router.post("/extract-url", response_model=ExtractUrlResponse)
async def extract_url_content(request: ExtractUrlRequest):
    """Fetch a Web URL or XML Sitemap and return clean Markdown pages for connector ingestion."""
    try:
        urls = (
            await extract_sitemap_urls(request.url, max_urls=request.max_pages)
            if request.is_sitemap
            else [request.url]
        )
        pages: list[ExtractedWebPage] = []
        for target_url in urls:
            try:
                title, markdown = await fetch_url_as_markdown(target_url)
                if markdown:
                    pages.append(
                        ExtractedWebPage(
                            url=target_url,
                            title=title or target_url,
                            markdown=markdown,
                        )
                    )
            except Exception:
                continue
        return ExtractUrlResponse(pages=pages)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"URL extraction failed: {str(exc)}")


@router.delete("/documents/{knowledge_base_id}/{document_id}")
async def delete_document_vectors(knowledge_base_id: str, document_id: str):
    """Delete all ChromaDB vectors associated with a document."""
    deleted_count = chroma_service.delete_document_chunks(
        knowledge_base_id=knowledge_base_id,
        document_id=document_id,
    )
    return {
        "status": "deleted",
        "knowledge_base_id": knowledge_base_id,
        "document_id": document_id,
        "deleted_chunks": deleted_count,
    }


@router.delete("/collections/{knowledge_base_id}")
async def delete_collection(knowledge_base_id: str):
    """Delete an entire ChromaDB collection for a knowledge base."""
    deleted = chroma_service.delete_collection(knowledge_base_id)
    return {
        "status": "deleted" if deleted else "not_found",
        "knowledge_base_id": knowledge_base_id,
    }

