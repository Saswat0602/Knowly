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
});

