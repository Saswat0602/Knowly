from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field

class ChunkMetadata(BaseModel):
    chunk_index: int
    page_number: Optional[int] = None
    token_count: int = 0
    document_id: str
    knowledge_base_id: str
    heading_path: List[str] = []
    parent_content: Optional[str] = None


class ChunkItem(BaseModel):
    content: str
    metadata: ChunkMetadata
    embedding: Optional[List[float]] = None
    embedding_text: Optional[str] = None


class EmbedRequest(BaseModel):
    texts: List[str] = Field(min_length=1, max_length=64)
    embedding_provider: str = "local"
    embedding_model: str = "all-MiniLM-L6-v2"
    embedding_dimensions: Optional[int] = None
    api_key: Optional[str] = None
    base_url: Optional[str] = None


class EmbedResponse(BaseModel):
    embeddings: List[List[float]]
    dimensions: int


class DocumentProcessRequest(BaseModel):
    document_id: str
    knowledge_base_id: str
    filename: str
    document_title: Optional[str] = None
    file_bytes_base64: Optional[str] = None
    file_url: Optional[str] = None
    format: str = "PDF"  # PDF, DOCX, TXT, MARKDOWN
    chunk_size: int = 800
    chunk_overlap: int = 80
    embedding_provider: str = "local"
    embedding_model: str = "all-MiniLM-L6-v2"
    embedding_dimensions: int = 384
    api_key: Optional[str] = None
    base_url: Optional[str] = None

class DocumentProcessResponse(BaseModel):
    document_id: str
    knowledge_base_id: str
    status: str
    chunk_count: int
    total_tokens: int
    collection_name: str
    chunks: List[ChunkItem] = []

class SearchQuery(BaseModel):
    knowledge_base_id: str
    query: str
    top_k: int = Field(default=5, ge=1, le=50)
    document_ids: Optional[List[str]] = None
    embedding_provider: str = "local"
    embedding_model: str = "all-MiniLM-L6-v2"
    embedding_dimensions: int = 384
    api_key: Optional[str] = None
    base_url: Optional[str] = None

class SearchResultItem(BaseModel):
    id: str
    content: str
    score: float
    metadata: Dict[str, Any]

class SearchResponse(BaseModel):
    query: str
    knowledge_base_id: str
    results: List[SearchResultItem]


class RerankDocument(BaseModel):
    id: str
    content: str
    score: float = 0.0


class RerankRequest(BaseModel):
    query: str
    documents: List[RerankDocument]
    top_n: Optional[int] = None


class RerankResultItem(BaseModel):
    id: str
    score: float


class RerankResponse(BaseModel):
    results: List[RerankResultItem]


class ExtractUrlRequest(BaseModel):
    url: str
    is_sitemap: bool = False
    max_pages: int = Field(default=10, ge=1, le=25)


class ExtractedWebPage(BaseModel):
    url: str
    title: str
    markdown: str


class ExtractUrlResponse(BaseModel):
    pages: List[ExtractedWebPage]


class ExtractNotionRequest(BaseModel):
    api_token: str
    database_id: Optional[str] = None
    page_ids: Optional[List[str]] = None
    max_pages: int = Field(default=15, ge=1, le=25)


class ExtractGdriveRequest(BaseModel):
    access_token: str
    folder_id: str
    max_files: int = Field(default=15, ge=1, le=25)

