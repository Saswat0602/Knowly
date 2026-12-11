import { z } from 'zod';
import {
  AgentToolDefinition,
  RetrievedChunk,
  evaluateMathExpression,
} from '@knowly/ai-core';
import { PrismaService } from '../../prisma/prisma.service';

export interface KnowledgeToolsContext {
  knowledgeBaseId: string;
  organizationId?: string;
  callerRole?: string;
  documentIds?: string[];
  enableHybrid?: boolean;
  enableReranking?: boolean;
  defaultTopK: number;
  minScore: number;
  prisma: PrismaService;
  retrieveChunks: (
    knowledgeBaseId: string,
    query: string,
    topK?: number,
    minScore?: number,
    options?: {
      enableHybrid?: boolean;
      enableReranking?: boolean;
      documentIds?: string[];
      organizationId?: string;
      callerRole?: string;
    },
  ) => Promise<RetrievedChunk[]>;
}

const searchSchema = z.object({
  query: z.string().min(1),
  topK: z.number().int().min(1).max(15).optional(),
});

const listDocsSchema = z.object({});

const readDocSchema = z
  .object({
    documentId: z.string().uuid().optional(),
    documentTitle: z.string().min(1).optional(),
    limit: z.number().int().min(1).max(10).optional(),
  })
  .refine((v) => Boolean(v.documentId || v.documentTitle), {
    message: 'Provide either documentId or documentTitle',
  });

const calcSchema = z.object({
  expression: z.string().min(1),
});

/**
 * Creates strictly workspace-isolated tool definitions for autonomous agent execution.
 */
export function createKnowledgeAgentTools(ctx: KnowledgeToolsContext): AgentToolDefinition[] {
  const searchTool: AgentToolDefinition = {
    name: 'search_knowledge_base',
    description:
      'Run hybrid semantic + keyword search with cross-encoder reranking across the active knowledge base.',
    parametersDescription: '{ "query": "specific search phrase", "topK": 5 }',
    parameterSchema: searchSchema as unknown as z.ZodType<Record<string, unknown>>,
    execute: async (rawArgs) => {
      const args = searchSchema.parse(rawArgs);
      const chunks = await ctx.retrieveChunks(
        ctx.knowledgeBaseId,
        args.query,
        args.topK ?? ctx.defaultTopK,
        ctx.minScore,
        {
          enableHybrid: ctx.enableHybrid,
          enableReranking: ctx.enableReranking,
          documentIds: ctx.documentIds,
          organizationId: ctx.organizationId,
          callerRole: ctx.callerRole,
        },
      );
      const docTitles = Array.from(new Set(chunks.map((c) => c.documentTitle ?? 'Document')));
      return {
        summary:
          chunks.length > 0
            ? `Found ${chunks.length} relevant chunk(s) across ${docTitles.length} document(s) for "${args.query}".`
            : `No matching chunks found for "${args.query}".`,
        chunks,
      };
    },
  };

  const listDocsTool: AgentToolDefinition = {
    name: 'list_knowledge_documents',
    description:
      'List available documents in the active knowledge base with their IDs, formats, statuses, and chunk counts.',
    parametersDescription: '{}',
    parameterSchema: listDocsSchema as unknown as z.ZodType<Record<string, unknown>>,
    execute: async () => {
      const docs = await ctx.prisma.document.findMany({
        where: {
          knowledgeBaseId: ctx.knowledgeBaseId,
          ...(ctx.callerRole ? { allowedRoles: { has: ctx.callerRole } } : {}),
          ...(ctx.documentIds && ctx.documentIds.length > 0 ? { id: { in: ctx.documentIds } } : {}),
        },
        select: {
          id: true,
          title: true,
          format: true,
          status: true,
          _count: { select: { chunks: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      });

      if (docs.length === 0) {
        return { summary: 'The knowledge base currently has no documents.' };
      }

      const formatted = docs
        .map((d) => `"${d.title}" (${d.format}, ${d.status}, ${d._count.chunks} chunks, id=${d.id})`)
        .join('; ');

      return {
        summary: `Knowledge base contains ${docs.length} document(s): ${formatted}`,
        data: { count: docs.length },
      };
    },
  };

  const readDocTool: AgentToolDefinition = {
    name: 'read_document_chunks',
    description:
      'Read sequential ordered chunks from a specific document by UUID or partial title for full-document inspection or summarization.',
    parametersDescription: '{ "documentId": "uuid-optional", "documentTitle": "title-optional", "limit": 6 }',
    parameterSchema: readDocSchema as unknown as z.ZodType<Record<string, unknown>>,
    execute: async (rawArgs) => {
      const args = readDocSchema.parse(rawArgs);
      if (
        args.documentId &&
        ctx.documentIds &&
        ctx.documentIds.length > 0 &&
        !ctx.documentIds.includes(args.documentId)
      ) {
        return {
          summary: `Access skipped: document ${args.documentId} is outside the user-selected document scope.`,
        };
      }

      const doc = await ctx.prisma.document.findFirst({
        where: {
          knowledgeBaseId: ctx.knowledgeBaseId,
          ...(ctx.callerRole ? { allowedRoles: { has: ctx.callerRole } } : {}),
          ...(ctx.organizationId
            ? { knowledgeBase: { organizationId: ctx.organizationId } }
            : {}),
          ...(ctx.documentIds && ctx.documentIds.length > 0
            ? { id: { in: ctx.documentIds } }
            : {}),
          ...(args.documentId
            ? { id: args.documentId }
            : { title: { contains: args.documentTitle ?? '', mode: 'insensitive' } }),
        },
        select: { id: true, title: true },
      });

      if (!doc) {
        return {
          summary: `Document "${args.documentTitle || args.documentId}" was not found in this knowledge base.`,
        };
      }

      const rows = await ctx.prisma.documentChunk.findMany({
        where: { documentId: doc.id },
        orderBy: { chunkIndex: 'asc' },
        take: args.limit ?? 6,
      });

      const chunks: RetrievedChunk[] = rows.map((r) => ({
        id: r.id,
        documentId: doc.id,
        documentTitle: doc.title,
        content: r.content,
        score: 0.9,
        metadata: {
          chunkIndex: r.chunkIndex,
          pageNumber: r.pageNumber ?? 1,
          tokenCount: r.tokenCount,
        },
      }));

      return {
        summary: `Loaded ${chunks.length} sequential chunk(s) from "${doc.title}".`,
        chunks,
      };
    },
  };

  const calcTool: AgentToolDefinition = {
    name: 'calculate_expression',
    description:
      'Safely compute exact arithmetic expressions (+, -, *, /, %, ^, parentheses). Use for totals, averages, or comparisons.',
    parametersDescription: '{ "expression": "(120 - 45) / 120 * 100" }',
    parameterSchema: calcSchema as unknown as z.ZodType<Record<string, unknown>>,
    execute: async (rawArgs) => {
      const args = calcSchema.parse(rawArgs);
      const value = evaluateMathExpression(args.expression);
      return {
        summary: `${args.expression} = ${value}`,
        data: { expression: args.expression, value },
      };
    },
  };

  return [searchTool, listDocsTool, readDocTool, calcTool];
}

