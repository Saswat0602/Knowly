import { DocumentFormat, UserRole } from '../enums/index.js';
import type { ChunkMetadata, UserLLMConfigDTO } from './index.js';

export interface InternalAuthVerifyRequestDTO {
  bearerToken?: string;
  apiKey?: string;
}

export interface InternalAuthVerifyResponseDTO {
  valid: boolean;
  organizationId: string;
  userId?: string;
  role: UserRole;
  authType: 'jwt' | 'api_key' | 'dev_fallback';
  scopes?: string[];
}

export interface InternalVaultResolveRequestDTO {
  organizationId: string;
}

export interface InternalVaultResolveResponseDTO {
  llmConfig: UserLLMConfigDTO | null;
  monthlyBudgetUsd?: number;
}

export interface InternalKbResolveRequestDTO {
  knowledgeBaseId?: string;
  organizationId?: string;
  publicShareToken?: string;
}

export interface InternalKbResolveResponseDTO {
  id: string;
  name: string;
  organizationId: string;
  systemPrompt: string | null;
  defaultTemperature: number | null;
  publicShareToken: string | null;
  embeddingProvider: string;
  embeddingModel: string;
  embeddingDimensions: number;
}

export interface InternalDocumentCatalogRequestDTO {
  knowledgeBaseId: string;
  organizationId: string;
  callerRole?: string;
  documentIds?: string[];
}

export interface InternalDocumentCatalogItemDTO {
  id: string;
  title: string;
  format: DocumentFormat | string;
  status: string;
  chunkCount: number;
  sourceUrl?: string;
}

export interface InternalDocumentChunksReadRequestDTO {
  knowledgeBaseId: string;
  organizationId: string;
  callerRole?: string;
  documentId?: string;
  documentTitle?: string;
  startChunkIndex?: number;
  limit?: number;
}

export interface InternalDocumentChunkExcerptDTO {
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  pageNumber?: number;
  content: string;
}

export interface InternalDocumentChunksReadResponseDTO {
  documentId: string;
  documentTitle: string;
  chunks: InternalDocumentChunkExcerptDTO[];
}

export interface InternalRetrievalSearchRequestDTO {
  knowledgeBaseId: string;
  organizationId?: string;
  callerRole?: string;
  query: string;
  topK: number;
  minScore: number;
  enableHybrid: boolean;
  enableReranking: boolean;
  documentIds?: string[];
}

export interface InternalRetrievedChunkDTO {
  id: string;
  documentId: string;
  documentTitle?: string;
  sourceUrl?: string;
  content: string;
  parentContent?: string;
  score: number;
  metadata: ChunkMetadata;
}

export interface InternalRetrievalSearchResponseDTO {
  chunks: InternalRetrievedChunkDTO[];
  timings: {
    retrievalMs: number;
    rerankMs: number;
  };
}

