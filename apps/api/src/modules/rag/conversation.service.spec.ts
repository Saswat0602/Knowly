import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ConversationService } from './conversation.service';
import type { PrismaService } from '../prisma/prisma.service';

describe('ConversationService', () => {
  it('appendTurn persists user + assistant messages with tokens, cost, and stage latencies', async () => {
    const calls: unknown[] = [];
    const mockPrisma = {
      chatMessage: {
        create: (arg: unknown) => {
          calls.push(arg);
          return arg;
        },
      },
      conversation: {
        update: (arg: unknown) => {
          calls.push(arg);
          return arg;
        },
      },
      $transaction: async (ops: unknown[]) => ops,
    } as unknown as PrismaService;

    const service = new ConversationService(mockPrisma);

    await service.appendTurn({
      conversationId: 'conv-1',
      userQuery: 'How does Knowly retrieve chunks?',
      rewrittenQuery: 'Knowly hybrid chunk retrieval',
      assistantAnswer: 'Knowly fuses ChromaDB and pgvector [1].',
      citations: [
        {
          citationId: 1,
          documentId: 'doc-1',
          documentTitle: 'Architecture Spec',
          pageNumber: 1,
          contentExcerpt: 'ChromaDB and pgvector...',
          relevanceScore: 0.92,
        },
      ],
      executionMode: 'standard',
      modelUsed: 'mock/mock-synthesizer',
      groundednessScore: 0.88,
      latencyMs: 145,
      tokensUsed: { promptTokens: 120, completionTokens: 45, totalTokens: 165 },
      estimatedCostUsd: 0.00012,
      stageLatencies: { queryRewriteMs: 12, retrievalMs: 38, rerankMs: 19, llmMs: 76 },
    });

    assert.equal(calls.length, 3);
    const assistantCall = calls[1] as { data: Record<string, unknown> };
    assert.equal(assistantCall.data.role, 'assistant');
    assert.equal(assistantCall.data.promptTokens, 120);
    assert.equal(assistantCall.data.completionTokens, 45);
    assert.equal(assistantCall.data.totalTokens, 165);
    assert.equal(assistantCall.data.estimatedCostUsd, 0.00012);
    assert.equal(assistantCall.data.queryRewriteMs, 12);
    assert.equal(assistantCall.data.retrievalMs, 38);
    assert.equal(assistantCall.data.rerankMs, 19);
  });

  it('appendTurn skips persistence when conversationId is omitted', async () => {
    let txCalled = false;
    const mockPrisma = {
      $transaction: async () => {
        txCalled = true;
      },
    } as unknown as PrismaService;

    const service = new ConversationService(mockPrisma);
    await service.appendTurn({
      userQuery: 'hi',
      assistantAnswer: 'hello',
      citations: [],
      groundednessScore: 1,
      latencyMs: 10,
    });

    assert.equal(txCalled, false);
  });
});

