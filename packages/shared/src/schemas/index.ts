import { z } from 'zod';
import { DocumentFormat } from '../enums/index.js';

export const createKnowledgeBaseSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(100),
  description: z.string().max(500).optional(),
  systemPrompt: z.string().max(4000).nullable().optional(),
  defaultTemperature: z.number().min(0).max(1.5).nullable().optional(),
  embeddingProvider: z.enum(['local', 'openai', 'ollama']).optional(),
  embeddingModel: z.string().min(1).max(120).optional(),
  embeddingDimensions: z.number().int().min(64).max(4096).optional(),
});

export type CreateKnowledgeBaseInput = z.infer<typeof createKnowledgeBaseSchema>;

export const updateKnowledgeBaseSchema = createKnowledgeBaseSchema.partial();
export type UpdateKnowledgeBaseInput = z.infer<typeof updateKnowledgeBaseSchema>;

export const uploadDocumentSchema = z.object({
  title: z.string().min(1, 'Title is required').max(255),
  knowledgeBaseId: z.string().uuid('Invalid knowledge base ID'),
  format: z.nativeEnum(DocumentFormat),
});

export type UploadDocumentInput = z.infer<typeof uploadDocumentSchema>;

export const ragQuerySchema = z.object({
  knowledgeBaseId: z.string().uuid('Invalid knowledge base ID'),
  query: z.string().min(1, 'Query is required').max(2000),
  topK: z.number().int().min(1).max(50).default(5),
  minRelevanceScore: z.number().min(0).max(1).default(0.5),
  enableHybridSearch: z.boolean().default(true),
  enableReranking: z.boolean().default(false),
  filterMetadata: z.record(z.union([z.string(), z.number(), z.boolean()])).optional(),
});

export type RagQueryInput = z.infer<typeof ragQuerySchema>;

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().optional(),
});

export type PaginationQueryInput = z.infer<typeof paginationQuerySchema>;

export const registerSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  organizationName: z.string().min(2).max(100).optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

export type LoginInput = z.infer<typeof loginSchema>;

