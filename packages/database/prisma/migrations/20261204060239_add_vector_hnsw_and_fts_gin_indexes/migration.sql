-- Add HNSW cosine similarity index for pgvector retrieval on document_chunks
CREATE INDEX IF NOT EXISTS "idx_document_chunks_embedding_hnsw"
  ON "document_chunks" USING hnsw ("embedding" vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- Add GIN Full-Text Search index matching RagService.retrieveKeywordChunks
CREATE INDEX IF NOT EXISTS "idx_document_chunks_content_fts_gin"
  ON "document_chunks" USING gin (to_tsvector('english', "content"));
