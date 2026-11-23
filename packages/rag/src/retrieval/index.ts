import { ChunkMetadata } from '@knowly/shared';

export interface RetrievedChunk {
  id: string;
  documentId: string;
  documentTitle?: string;
  content: string;
  score: number;
  metadata: ChunkMetadata;
}

export interface RetrievalOptions {
  knowledgeBaseId: string;
  topK?: number;
  minScore?: number;
  filterMetadata?: Record<string, string | number | boolean>;
  enableHybrid?: boolean;
}

export interface IRetriever {
  retrieve(query: string, options: RetrievalOptions): Promise<RetrievedChunk[]>;
}

