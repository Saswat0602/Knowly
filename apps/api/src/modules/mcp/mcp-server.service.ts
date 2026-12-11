import { Injectable } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';
import { RagService } from '../rag/rag.service';
import { AgentWorkflowService } from '../rag/agent-workflow.service';
import type { WorkspaceContext } from '../auth/auth.guard';

interface McpToolResult {
  [key: string]: unknown;
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}

/**
 * Registers a Zod-validated MCP tool without triggering deep Zod v3/v4 conditional
 * type instantiation in `@modelcontextprotocol/sdk` under TypeScript.
 */
function bindTool<TSchema extends z.ZodObject<z.ZodRawShape>>(
  server: McpServer,
  name: string,
  title: string,
  description: string,
  schema: TSchema,
  handler: (args: z.infer<TSchema>) => Promise<McpToolResult>,
): void {
  const register = server.registerTool.bind(server) as unknown as (
    n: string,
    cfg: {
      title?: string;
      description?: string;
      inputSchema?: Record<string, z.ZodTypeAny>;
    },
    cb: (raw: Record<string, unknown>) => Promise<McpToolResult>,
  ) => unknown;

  const shape = Object.keys(schema.shape).length > 0 ? schema.shape : undefined;
  register(name, { title, description, inputSchema: shape }, (raw) =>
    handler(schema.parse(raw ?? {})),
  );
}

/**
 * Builds a workspace-isolated MCP Server instance exposing Knowly's Knowledge Bases,
 * hybrid search, document chunk inspection, and RAG/Agent synthesis tools.
 */
@Injectable()
export class McpServerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ragService: RagService,
    private readonly agentWorkflow: AgentWorkflowService,
  ) {}

  createScopedServer(workspace: WorkspaceContext): McpServer {
    const server = new McpServer({
      name: 'knowly-mcp-server',
      version: '1.0.0',
    });

    bindTool(
      server,
      'list_knowledge_bases',
      'List Knowledge Bases',
      'List all Knowledge Bases accessible in the active workspace.',
      z.object({}),
      async () => {
        const kbs = await this.prisma.knowledgeBase.findMany({
          where: { organizationId: workspace.organizationId },
          include: { _count: { select: { documents: true } } },
          orderBy: { createdAt: 'desc' },
        });
        const payload = kbs.map((kb) => ({
          id: kb.id,
          name: kb.name,
          description: kb.description,
          documentCount: kb._count.documents,
        }));
        return { content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }] };
      },
    );

    bindTool(
      server,
      'list_documents',
      'List Documents',
      'List indexed documents and chunk counts inside a Knowledge Base.',
      z.object({
        knowledgeBaseId: z.string().uuid().describe('Target Knowledge Base UUID'),
      }),
      async ({ knowledgeBaseId }) => {
        await this.ragService.verifyKnowledgeBaseAccess(knowledgeBaseId, workspace.organizationId);
        const docs = await this.prisma.document.findMany({
          where: { knowledgeBaseId },
          include: { _count: { select: { chunks: true } } },
          orderBy: { createdAt: 'desc' },
        });
        const payload = docs.map((d) => ({
          id: d.id,
          title: d.title,
          format: d.format,
          status: d.status,
          chunkCount: d._count.chunks,
          sourceUrl: d.sourceUrl,
        }));
        return { content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }] };
      },
    );

    bindTool(
      server,
      'search_knowledge_base',
      'Search Knowledge Base',
      'Run hybrid semantic + keyword search with FlashRank reranking across a Knowledge Base.',
      z.object({
        knowledgeBaseId: z.string().uuid().describe('Target Knowledge Base UUID'),
        query: z.string().min(1).describe('Search query'),
        topK: z.number().int().min(1).max(20).optional().default(5),
      }),
      async ({ knowledgeBaseId, query, topK }) => {
        const chunks = await this.ragService.retrieveChunks(knowledgeBaseId, query, topK, 0, {
          enableHybrid: true,
          enableReranking: true,
          organizationId: workspace.organizationId,
          callerRole: workspace.role,
        });
        const payload = chunks.map((c) => ({
          documentId: c.documentId,
          documentTitle: c.documentTitle,
          score: c.score,
          pageNumber: c.metadata.pageNumber,
          headingPath: c.metadata.headingPath,
          content: c.parentContent ?? c.content,
        }));
        return { content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }] };
      },
    );

    bindTool(
      server,
      'read_document_chunks',
      'Read Document Chunks',
      'Read ordered chunks from a specific document inside the workspace.',
      z.object({
        documentId: z.string().uuid().describe('Target Document UUID'),
        limit: z.number().int().min(1).max(20).optional().default(8),
      }),
      async ({ documentId, limit }) => {
        const doc = await this.prisma.document.findFirst({
          where: {
            id: documentId,
            knowledgeBase: { organizationId: workspace.organizationId },
            ...(workspace.role ? { allowedRoles: { has: workspace.role } } : {}),
          },
          select: { id: true, title: true },
        });
        if (!doc) {
          return {
            content: [{ type: 'text', text: `Document ${documentId} not found in workspace.` }],
            isError: true,
          };
        }
        const chunks = await this.prisma.documentChunk.findMany({
          where: { documentId },
          orderBy: { chunkIndex: 'asc' },
          take: limit,
        });
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  documentTitle: doc.title,
                  chunks: chunks.map((c) => ({
                    chunkIndex: c.chunkIndex,
                    pageNumber: c.pageNumber,
                    content: c.content,
                  })),
                },
                null,
                2,
              ),
            },
          ],
        };
      },
    );

    bindTool(
      server,
      'ask_knowly',
      'Ask Knowly RAG / Agent',
      'Generate a grounded answer with citations from a Knowledge Base using Standard RAG or Agentic CRAG.',
      z.object({
        knowledgeBaseId: z.string().uuid().describe('Target Knowledge Base UUID'),
        query: z.string().min(1).describe('Question to answer'),
        mode: z.enum(['standard', 'agent']).optional().default('standard'),
      }),
      async ({ knowledgeBaseId, query, mode }) => {
        const dto = {
          knowledgeBaseId,
          query,
          mode,
          topK: 5,
          enableHybrid: true,
          enableReranking: true,
          enableQueryRewrite: false,
          persistConversation: false,
        };
        const result =
          mode === 'agent'
            ? await this.agentWorkflow.executeQuery(
                dto,
                workspace.organizationId,
                workspace.userId,
                workspace.role,
              )
            : await this.ragService.query(
                dto,
                workspace.organizationId,
                workspace.userId,
                workspace.role,
              );

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  answer: result.answer,
                  groundednessScore: result.groundednessScore,
                  citations: result.citations,
                  cacheHit: result.cacheHit,
                },
                null,
                2,
              ),
            },
          ],
        };
      },
    );

    return server;
  }
}
