import { Injectable, Logger } from '@nestjs/common';
import { getTraceHeaders } from '../../common/middleware/request-id.middleware';

export interface VectorSearchResult {
  id: string;
  content: string;
  metadata: {
    document_id?: string;
    documentId?: string;
    chunk_index?: number;
    chunkIndex?: number;
    page_number?: number;
    pageNumber?: number;
    token_count?: number;
    tokenCount?: number;
    [key: string]: unknown;
  };
  score: number;
}

export interface VectorEmbeddingOptions {
  embeddingProvider?: string;
  embeddingModel?: string;
  embeddingDimensions?: number;
  apiKey?: string;
  baseURL?: string;
}

/**
 * HTTP client for the Python RAG service (ChromaDB vector indexing, search, and deletion).
 * Normalizes RAG_SERVICE_URL whether configured as host:port or host:port/api/v1.
 */
@Injectable()
export class VectorStoreService {
  private readonly logger = new Logger(VectorStoreService.name);
  private readonly apiBaseUrl: string;

  constructor() {
    this.apiBaseUrl = this.normalizeApiBaseUrl(process.env.RAG_SERVICE_URL);
  }

  private normalizeApiBaseUrl(rawUrl?: string): string {
    const base = (rawUrl || 'http://localhost:8001').trim().replace(/\/+$/, '');
    return base.endsWith('/api/v1') ? base : `${base}/api/v1`;
  }

  private buildHeaders(includeJsonContentType = true): Record<string, string> {
    return {
      ...(includeJsonContentType ? { 'Content-Type': 'application/json' } : {}),
      ...getTraceHeaders(),
    };
  }

  /**
   * Perform semantic vector similarity search against ChromaDB.
   * Returns null if the Python RAG service is unreachable or returns an error.
   */
  async search(
    knowledgeBaseId: string,
    query: string,
    topK: number,
    documentIds?: string[],
    embeddingOptions?: VectorEmbeddingOptions,
  ): Promise<VectorSearchResult[] | null> {
    try {
      const response = await fetch(`${this.apiBaseUrl}/search`, {
        method: 'POST',
        headers: this.buildHeaders(true),
        body: JSON.stringify({
          knowledge_base_id: knowledgeBaseId,
          query,
          top_k: topK,
          ...(documentIds && documentIds.length > 0 ? { document_ids: documentIds } : {}),
          ...(embeddingOptions?.embeddingProvider
            ? { embedding_provider: embeddingOptions.embeddingProvider }
            : {}),
          ...(embeddingOptions?.embeddingModel
            ? { embedding_model: embeddingOptions.embeddingModel }
            : {}),
          ...(embeddingOptions?.embeddingDimensions
            ? { embedding_dimensions: embeddingOptions.embeddingDimensions }
            : {}),
          ...(embeddingOptions?.apiKey ? { api_key: embeddingOptions.apiKey } : {}),
          ...(embeddingOptions?.baseURL ? { base_url: embeddingOptions.baseURL } : {}),
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        this.logger.warn(`Vector search returned status ${response.status} from ${this.apiBaseUrl}/search`);
        return null;
      }

      const data = (await response.json()) as { results?: VectorSearchResult[] };
      return data.results ?? [];
    } catch (err) {
      this.logger.warn(
        `Python RAG service unreachable (${err instanceof Error ? err.message : err}).`,
      );
      return null;
    }
  }

  /**
   * Generate a 384-dim local embedding vector for pgvector similarity search.
   */
  async embedText(text: string): Promise<number[] | null> {
    try {
      const response = await fetch(`${this.apiBaseUrl}/embed`, {
        method: 'POST',
        headers: this.buildHeaders(true),
        body: JSON.stringify({ texts: [text] }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) return null;
      const data = (await response.json()) as { embeddings?: number[][] };
      return data.embeddings?.[0] ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Neural cross-encoder reranking via Python FlashRank service.
   * Returns null if service is unreachable so caller can fall back gracefully.
   */
  async rerank(
    query: string,
    documents: Array<{ id: string; content: string; score: number }>,
    topN?: number,
  ): Promise<Array<{ id: string; score: number }> | null> {
    if (documents.length === 0) return [];
    try {
      const response = await fetch(`${this.apiBaseUrl}/rerank`, {
        method: 'POST',
        headers: this.buildHeaders(true),
        body: JSON.stringify({ query, documents, top_n: topN }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) return null;
      const data = (await response.json()) as {
        results?: Array<{ id: string; score: number }>;
      };
      return data.results ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Remove all indexed vector chunks for a document from ChromaDB.
   */
  async deleteDocumentVectors(knowledgeBaseId: string, documentId: string): Promise<number> {
    const url = `${this.apiBaseUrl}/documents/${encodeURIComponent(knowledgeBaseId)}/${encodeURIComponent(documentId)}`;
    try {
      const response = await fetch(url, {
        method: 'DELETE',
        headers: this.buildHeaders(false),
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        this.logger.warn(`Failed to delete ChromaDB vectors for document ${documentId}: HTTP ${response.status}`);
        return 0;
      }

      const data = (await response.json()) as { deleted_chunks?: number };
      const deletedCount = data.deleted_chunks ?? 0;
      this.logger.log(`Deleted ${deletedCount} vector chunk(s) from ChromaDB for document ${documentId}`);
      return deletedCount;
    } catch (err) {
      this.logger.warn(
        `Could not delete ChromaDB vectors for document ${documentId} (${err instanceof Error ? err.message : err}).`,
      );
      return 0;
    }
  }

  /**
   * Delete an entire ChromaDB collection when a Knowledge Base is deleted.
   */
  async deleteCollection(knowledgeBaseId: string): Promise<void> {
    const url = `${this.apiBaseUrl}/collections/${encodeURIComponent(knowledgeBaseId)}`;
    try {
      const response = await fetch(url, {
        method: 'DELETE',
        headers: this.buildHeaders(false),
        signal: AbortSignal.timeout(10000),
      });
      if (response.ok) {
        this.logger.log(`Deleted ChromaDB collection for KB ${knowledgeBaseId}`);
      }
    } catch (err) {
      this.logger.warn(
        `Could not delete ChromaDB collection for KB ${knowledgeBaseId} (${err instanceof Error ? err.message : err}).`,
      );
    }
  }
}

