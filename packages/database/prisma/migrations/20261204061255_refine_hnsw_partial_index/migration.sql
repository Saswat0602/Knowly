-- Replace unmanaged full-column HNSW index with partial HNSW index (WHERE embedding IS NOT NULL)
-- so Prisma sees zero schema drift while PostgreSQL accelerates every vector query.
DROP INDEX IF EXISTS "idx_document_chunks_embedding_hnsw";

CREATE INDEX IF NOT EXISTS "idx_document_chunks_embedding_hnsw"
  ON "document_chunks" USING hnsw ("embedding" vector_cosine_ops)
  WITH (m = 16, ef_construction = 64)
  WHERE ("embedding" IS NOT NULL);
