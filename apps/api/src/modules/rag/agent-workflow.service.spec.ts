import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MockAIProvider } from '@knowly/ai-core';
import { AgentWorkflowService } from './agent-workflow.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { RagService } from './rag.service';
import type { ConversationService } from './conversation.service';

describe('AgentWorkflowService', () => {
  it('executeQuery runs multi-step agent workflow and persists agentSteps and tokens', async () => {
    const appendedTurns: Array<Record<string, unknown>> = [];

    const mockPrisma = {
      document: {
        findMany: async () => [
          {
            id: 'doc-1',
            title: 'Architecture Spec',
            format: 'MD',
            status: 'COMPLETED',
            chunkCount: 4,
          },
        ],
      },
    } as unknown as PrismaService;

    const mockRagService = {
      verifyKnowledgeBaseAccess: async () => undefined,
      resolveLLMProvider: () => new MockAIProvider(),
      resolveWorkspaceLLMProvider: async () => new MockAIProvider(),
      retrieveChunks: async () => [
        {
          id: 'chunk-1',
          documentId: 'doc-1',
          documentTitle: 'Architecture Spec',
          content: 'Knowly uses 384-dimensional embeddings.',
          score: 0.9,
          metadata: { chunkIndex: 0, pageNumber: 1, tokenCount: 8 },
        },
      ],
      formatProviderError: (provider: string, err: unknown) => `${provider}: ${String(err)}`,
    } as unknown as RagService;

    const mockConversations = {
      resolveOrCreate: async () => ({ conversationId: 'conv-agent-1', history: [] }),
      appendTurn: async (turn: Record<string, unknown>) => {
        appendedTurns.push(turn);
      },
    } as unknown as ConversationService;

    const service = new AgentWorkflowService(mockPrisma, mockRagService, mockConversations);

    const result = await service.executeQuery(
      {
        knowledgeBaseId: 'kb-1',
        query: 'Explain embeddings and calculate 384 * 4',
        mode: 'agent',
        maxAgentSteps: 3,
        topK: 5,
      },
      'org-1',
      'user-1',
    );

    assert.equal(result.executionMode, 'agent');
    assert.equal(result.modelUsed, 'mock/mock-synthesizer');
    assert.ok(Array.isArray(result.agentSteps) && result.agentSteps.length >= 3);
    assert.ok(result.tokensUsed && result.tokensUsed.totalTokens > 0);
    assert.equal(appendedTurns.length, 1);
    assert.equal(appendedTurns[0]?.executionMode, 'agent');
  });

  it('streamQuery with durable=true executes LangGraph workflow and emits done event', async () => {
    const prevDbUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;

    try {
      const mockPrisma = {
        document: { findMany: async () => [] },
      } as unknown as PrismaService;
      const mockRagService = {
        verifyKnowledgeBaseAccess: async () => ({
          id: 'kb-1',
          defaultTemperature: 0.2,
          systemPrompt: null,
        }),
        resolveLLMProvider: () => new MockAIProvider(),
        resolveWorkspaceLLMProvider: async () => new MockAIProvider(),
        retrieveChunks: async () => [
          {
            id: 'chunk-lg',
            documentId: 'doc-1',
            documentTitle: 'Architecture Spec',
            content: 'LangGraph provides durable checkpoints.',
            score: 0.92,
            metadata: { chunkIndex: 0, pageNumber: 1, tokenCount: 6 },
          },
        ],
        resolveStreamingUsage: () => ({
          promptTokens: 30,
          completionTokens: 15,
          totalTokens: 45,
          estimatedCostUsd: 0,
        }),
        formatProviderError: (provider: string, err: unknown) => `${provider}: ${String(err)}`,
      } as unknown as RagService;
      const mockConversations = {
        resolveOrCreate: async () => ({ conversationId: 'conv-lg-1', history: [] }),
        appendTurn: async () => undefined,
      } as unknown as ConversationService;

      const service = new AgentWorkflowService(mockPrisma, mockRagService, mockConversations);
      const events: Array<Record<string, unknown>> = [];
      for await (const ev of service.streamQuery(
        {
          knowledgeBaseId: 'kb-1',
          query: 'How does LangGraph work?',
          mode: 'agent',
          durable: true,
        },
        'org-1',
        'user-1',
      )) {
        events.push(ev as unknown as Record<string, unknown>);
      }

      assert.ok(events.some((e) => e.type === 'agent_step'));
      assert.ok(events.some((e) => e.type === 'done'));
    } finally {
      if (prevDbUrl !== undefined) {
        process.env.DATABASE_URL = prevDbUrl;
      }
    }
  });

  it('persists AgentApproval on interrupt and rejects cross-workspace approval resolution', async () => {
    const prevDbUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;

    try {
      const updatedApprovals: Array<Record<string, unknown>> = [];
      const mockPrisma = {
        document: { findMany: async () => [] },
        mcpServerConnection: {
          findMany: async () => [],
        },
        agentApproval: {
          create: async ({ data }: { data: Record<string, unknown> }) => ({
            id: '11111111-1111-4111-8111-111111111111',
            ...data,
          }),
          findUnique: async ({ where }: { where: { id: string } }) =>
            where.id === '11111111-1111-4111-8111-111111111111'
              ? { id: where.id, organizationId: 'org-1' }
              : null,
          update: async ({ data }: { data: Record<string, unknown> }) => {
            updatedApprovals.push(data);
            return data;
          },
        },
        agentActionReceipt: {
          findUnique: async () => null,
          upsert: async () => ({}),
        },
      } as unknown as PrismaService;

      const mockRagService = {
        verifyKnowledgeBaseAccess: async () => ({
          id: 'kb-1',
          defaultTemperature: 0.2,
          systemPrompt: null,
        }),
        resolveWorkspaceLLMProvider: async () => new MockAIProvider(),
        retrieveChunks: async () => [],
        formatProviderError: (provider: string, err: unknown) => `${provider}: ${String(err)}`,
      } as unknown as RagService;

      const mockConversations = {
        resolveOrCreate: async () => ({ conversationId: 'conv-hitl-1', history: [] }),
        appendTurn: async () => undefined,
      } as unknown as ConversationService;

      const service = new AgentWorkflowService(mockPrisma, mockRagService, mockConversations);

      const errorEvents: Array<Record<string, unknown>> = [];
      for await (const ev of service.streamResume(
        {
          knowledgeBaseId: 'kb-1',
          threadId: 'conv-hitl-1',
          approvalId: '11111111-1111-4111-8111-111111111111',
          query: 'Run sensitive tool',
          approved: false,
          feedback: 'Denied from wrong workspace',
        },
        'org-attacker',
        'OWNER',
        'user-attacker',
      )) {
        errorEvents.push(ev as unknown as Record<string, unknown>);
      }
      assert.equal(errorEvents[0]?.type, 'error');
      assert.match(String(errorEvents[0]?.message), /another workspace/i);
      assert.equal(updatedApprovals.length, 0);
    } finally {
      if (prevDbUrl !== undefined) {
        process.env.DATABASE_URL = prevDbUrl;
      }
    }
  });
});

