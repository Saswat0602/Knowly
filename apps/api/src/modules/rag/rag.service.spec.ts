import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RagService } from './rag.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { VectorStoreService } from './vector-store.service';
import type { ConversationService } from './conversation.service';

describe('RagService', () => {
  function createMocks() {
    const appendedTurns: unknown[] = [];

    const mockPrisma = {
      knowledgeBase: {
        findFirst: async () => ({ id: 'kb-1' }),
      },
      document: {
        findMany: async () => [{ id: 'doc-1', title: 'Engineering Spec' }],
      },
      $queryRaw: async () => [],
    } as unknown as PrismaService;

    const mockVectorStore = {
      search: async () => [
        {
          id: 'chunk-1',
          content: 'Knowly uses ChromaDB and pgvector for hybrid retrieval.',
          score: 0.91,
          metadata: { document_id: 'doc-1', chunk_index: 0, page_number: 1, token_count: 12 },
        },
      ],
      rerank: async (_q: string, docs: Array<{ id: string; score: number }>) =>
        docs.map((d) => ({ id: d.id, score: 0.95 })),
      embedText: async () => null,
    } as unknown as VectorStoreService;

    const mockConversations = {
      resolveOrCreate: async () => ({ conversationId: 'conv-1', history: [] }),
      appendTurn: async (turn: unknown) => {
        appendedTurns.push(turn);
      },
    } as unknown as ConversationService;

    return { mockPrisma, mockVectorStore, mockConversations, appendedTurns };
  }

  it('query executes retrieval, reranking, mock LLM synthesis, and records stage latencies', async () => {
    const { mockPrisma, mockVectorStore, mockConversations, appendedTurns } = createMocks();
    const service = new RagService(mockPrisma, mockVectorStore, mockConversations);

    const result = await service.query(
      {
        knowledgeBaseId: 'kb-1',
        query: 'How does Knowly handle retrieval?',
        topK: 5,
        minScore: 0,
        enableHybrid: true,
        enableReranking: true,
        enableQueryRewrite: false,
      },
      'org-1',
      'user-1',
    );

    assert.ok(result.answer.length > 0);
    assert.equal(result.citations.length, 1);
    assert.equal(result.citations[0]?.documentTitle, 'Engineering Spec');
    assert.equal(result.executionMode, 'standard');
    assert.equal(result.modelUsed, 'mock/mock-synthesizer');
    assert.ok(result.stageLatencies);
    assert.equal(typeof result.stageLatencies?.retrievalMs, 'number');
    assert.equal(typeof result.stageLatencies?.rerankMs, 'number');
    assert.equal(typeof result.stageLatencies?.llmMs, 'number');
    assert.equal(appendedTurns.length, 1);
  });

  it('retrieveChunks populates timings out-parameter', async () => {
    const { mockPrisma, mockVectorStore, mockConversations } = createMocks();
    const service = new RagService(mockPrisma, mockVectorStore, mockConversations);
    const timings: { retrievalMs?: number; rerankMs?: number } = {};

    const chunks = await service.retrieveChunks('kb-1', 'hybrid retrieval', 5, 0, {
      enableHybrid: false,
      enableReranking: true,
      organizationId: 'org-1',
      timings,
    });

    assert.equal(chunks.length, 1);
    assert.equal(typeof timings.retrievalMs, 'number');
    assert.equal(typeof timings.rerankMs, 'number');
  });
});

