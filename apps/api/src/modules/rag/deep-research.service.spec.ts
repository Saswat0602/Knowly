import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MockAIProvider } from '@knowly/ai-core';
import { DeepResearchService } from './deep-research.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { RagService } from './rag.service';
import type { ConversationService } from './conversation.service';

describe('DeepResearchService', () => {
  it('executeQuery synthesizes verified researchReport and persists to ConversationService', async () => {
    const appendedTurns: Array<Record<string, unknown>> = [];

    const mockPrisma = {
      document: {
        findMany: async () => [
          { id: 'doc-1', sourceUrl: 'https://github.com/acme/knowly/blob/main/ARCH.md' },
        ],
      },
    } as unknown as PrismaService;

    const mockRagService = {
      verifyKnowledgeBaseAccess: async () => ({
        id: 'kb-1',
        systemPrompt: null,
        defaultTemperature: 0.2,
      }),
      resolveWorkspaceLLMProvider: async () => new MockAIProvider(),
      retrieveChunks: async () => [
        {
          id: 'chunk-1',
          documentId: 'doc-1',
          documentTitle: 'Architecture Spec',
          content: 'Knowly uses pgvector HNSW indexing and ChromaDB for hybrid vector retrieval.',
          score: 0.93,
          metadata: { chunkIndex: 0, pageNumber: 1, tokenCount: 14 },
        },
      ],
      formatProviderError: (provider: string, err: unknown) => `${provider}: ${String(err)}`,
    } as unknown as RagService;

    const mockConversations = {
      resolveOrCreate: async () => ({ conversationId: 'conv-dr-1', history: [] }),
      appendTurn: async (turn: Record<string, unknown>) => {
        appendedTurns.push(turn);
      },
    } as unknown as ConversationService;

    const service = new DeepResearchService(mockPrisma, mockRagService, mockConversations);
    const prevKey = process.env.TAVILY_API_KEY;
    delete process.env.TAVILY_API_KEY;

    try {
      const response = await service.executeQuery(
        {
          knowledgeBaseId: 'kb-1',
          query: 'Compare pgvector and ChromaDB in Knowly',
          mode: 'deep_research',
          enableWebSearch: false,
        },
        'org-1',
        'user-1',
      );

      assert.equal(response.executionMode, 'deep_research');
      assert.ok(response.researchReport);
      assert.equal(response.researchReport.verificationScore, 1);
      assert.equal(response.researchReport.sources[0]?.url, 'https://github.com/acme/knowly/blob/main/ARCH.md');
      assert.equal(appendedTurns.length, 1);
      assert.equal(appendedTurns[0]?.executionMode, 'deep_research');
      assert.ok(appendedTurns[0]?.researchReport);
    } finally {
      if (prevKey !== undefined) process.env.TAVILY_API_KEY = prevKey;
    }
  });

  it('streamQuery emits meta, agent_step, citations, research_report, tokens, and done', async () => {
    const mockPrisma = {
      document: { findMany: async () => [] },
    } as unknown as PrismaService;

    const mockRagService = {
      verifyKnowledgeBaseAccess: async () => ({ id: 'kb-1', systemPrompt: null }),
      resolveWorkspaceLLMProvider: async () => new MockAIProvider(),
      retrieveChunks: async () => [
        {
          id: 'chunk-2',
          documentId: 'doc-sec',
          documentTitle: 'Security Spec',
          content: 'AES-256-GCM encrypts all workspace API credentials.',
          score: 0.9,
          metadata: { chunkIndex: 0, pageNumber: 1, tokenCount: 10 },
        },
      ],
      formatProviderError: (provider: string, err: unknown) => `${provider}: ${String(err)}`,
    } as unknown as RagService;

    const mockConversations = {
      resolveOrCreate: async () => ({ conversationId: 'conv-dr-stream', history: [] }),
      appendTurn: async () => undefined,
    } as unknown as ConversationService;

    const service = new DeepResearchService(mockPrisma, mockRagService, mockConversations);
    const events: Array<Record<string, unknown>> = [];
    for await (const ev of service.streamQuery(
      {
        knowledgeBaseId: 'kb-1',
        query: 'How are workspace keys encrypted?',
        mode: 'deep_research',
        enableWebSearch: false,
      },
      'org-1',
      'user-1',
    )) {
      events.push(ev as unknown as Record<string, unknown>);
    }

    assert.ok(events.some((e) => e.type === 'meta' && e.executionMode === 'deep_research'));
    assert.ok(events.some((e) => e.type === 'agent_step'));
    assert.ok(events.some((e) => e.type === 'citations'));
    assert.ok(events.some((e) => e.type === 'research_report'));
    assert.ok(events.some((e) => e.type === 'token'));
    assert.ok(events.some((e) => e.type === 'done' && e.researchReport));
  });
});

