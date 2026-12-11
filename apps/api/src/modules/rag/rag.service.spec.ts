import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RagService } from './rag.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { VectorStoreService } from './vector-store.service';
import type { ConversationService } from './conversation.service';
import type { RagCacheService } from './rag-cache.service';
import type { VaultService } from '../vault/vault.service';
import type { UsageService } from '../usage/usage.service';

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

  it('returns semantic cache hit without re-running retrieval or LLM', async () => {
    let searchCalled = false;
    const { mockPrisma, mockVectorStore, mockConversations } = createMocks();
    (mockVectorStore as unknown as { search: () => Promise<unknown[]> }).search = async () => {
      searchCalled = true;
      return [];
    };

    const mockCache = {
      get: async () => ({
        hitType: 'semantic' as const,
        payload: {
          answer: 'Cached semantic answer [1]',
          citations: [],
          groundednessScore: 0.95,
          modelUsed: 'mock/mock-synthesizer',
          executionMode: 'standard' as const,
          tokensUsed: { promptTokens: 50, completionTokens: 15, totalTokens: 65, estimatedCostUsd: 0 },
          stageLatencies: { queryRewriteMs: 0, retrievalMs: 25, rerankMs: 10, llmMs: 12 },
        },
      }),
      set: async () => undefined,
    } as unknown as RagCacheService;

    const service = new RagService(mockPrisma, mockVectorStore, mockConversations, mockCache);
    const result = await service.query(
      {
        knowledgeBaseId: 'kb-1',
        query: 'How does Knowly retrieve documents?',
      },
      'org-1',
      'user-1',
    );

    assert.equal(searchCalled, false);
    assert.equal(result.cacheHit, 'semantic');
    assert.equal(result.answer, 'Cached semantic answer [1]');
  });

  it('streamQuery captures exact provider onUsage callback tokens', async () => {
    const { mockPrisma, mockVectorStore, mockConversations } = createMocks();
    const service = new RagService(mockPrisma, mockVectorStore, mockConversations);

    const events: Array<Record<string, unknown>> = [];
    for await (const ev of service.streamQuery(
      {
        knowledgeBaseId: 'kb-1',
        query: 'How does Knowly handle retrieval?',
        enableQueryRewrite: false,
      },
      'org-1',
      'user-1',
    )) {
      events.push(ev as unknown as Record<string, unknown>);
    }

    const doneEvent = events.find((e) => e.type === 'done');
    assert.ok(doneEvent);
    const tokens = doneEvent.tokensUsed as { totalTokens: number } | undefined;
    assert.ok(tokens && tokens.totalTokens > 0);
  });

  it('prepends KB custom systemPrompt and forwards defaultTemperature to LLM provider', async () => {
    const capturedCalls: Array<{
      messages: Array<{ role: string; content: string }>;
      temperature?: number;
    }> = [];
    const { mockPrisma, mockVectorStore, mockConversations } = createMocks();
    (mockPrisma.knowledgeBase as unknown as { findFirst: () => Promise<unknown> }).findFirst =
      async () => ({
        id: 'kb-1',
        organizationId: 'org-1',
        systemPrompt: 'Always respond as a senior compliance auditor.',
        defaultTemperature: 0.45,
        publicShareToken: null,
      });

    const service = new RagService(mockPrisma, mockVectorStore, mockConversations);
    const fakeProvider = {
      providerName: 'openai',
      modelName: 'gpt-4o-mini',
      chatCompletion: async (
        messages: Array<{ role: string; content: string }>,
        opts?: { temperature?: number },
      ) => {
        capturedCalls.push({ messages, temperature: opts?.temperature });
        return {
          content: 'Compliant finding [1].',
          usage: { promptTokens: 20, completionTokens: 10, totalTokens: 30 },
        };
      },
      streamChatCompletion: async function* () {
        yield 'Compliant';
      },
      embed: async () => [],
    };
    (
      service as unknown as { resolveWorkspaceLLMProvider: () => Promise<unknown> }
    ).resolveWorkspaceLLMProvider = async () => fakeProvider;

    const result = await service.query(
      {
        knowledgeBaseId: 'kb-1',
        query: 'Verify compliance policy',
        enableQueryRewrite: false,
      },
      'org-1',
      'user-1',
    );

    assert.equal(result.answer, 'Compliant finding [1].');
    assert.equal(capturedCalls.length, 1);
    assert.equal(capturedCalls[0]?.temperature, 0.45);
    assert.ok(
      capturedCalls[0]?.messages[0]?.content.includes(
        'Always respond as a senior compliance auditor.',
      ),
    );
  });

  it('enforces pre-retrieval document ACLs so VIEWER never retrieves ADMIN-only documents', async () => {
    let vectorSearchCalled = false;
    let passedDocIdsToSearch: string[] | undefined;

    const mockPrisma = {
      knowledgeBase: {
        findFirst: async () => ({
          id: 'kb-acl',
          organizationId: 'org-1',
          systemPrompt: null,
          defaultTemperature: 0.2,
          publicShareToken: null,
        }),
      },
      document: {
        findMany: async ({ where }: { where: Record<string, unknown> }) => {
          const roleFilter = (where.allowedRoles as { has?: string } | undefined)?.has;
          if (roleFilter === 'VIEWER') {
            return [];
          }
          return [{ id: 'doc-secret', title: 'Executive Financials' }];
        },
      },
      $queryRaw: async () => [],
    } as unknown as PrismaService;

    const mockVectorStore = {
      search: async (_kbId: string, _q: string, _k: number, docIds?: string[]) => {
        vectorSearchCalled = true;
        passedDocIdsToSearch = docIds;
        return [
          {
            id: 'chunk-secret',
            content: 'Confidential salary budget.',
            score: 0.99,
            metadata: { document_id: 'doc-secret', chunk_index: 0, page_number: 1, token_count: 4 },
          },
        ];
      },
      rerank: async (_q: string, docs: Array<{ id: string; score: number }>) => docs,
      embedText: async () => null,
    } as unknown as VectorStoreService;

    const mockConversations = {
      resolveOrCreate: async () => ({ conversationId: 'conv-acl', history: [] }),
      appendTurn: async () => undefined,
    } as unknown as ConversationService;

    const service = new RagService(mockPrisma, mockVectorStore, mockConversations);

    const viewerChunks = await service.retrieveChunks('kb-acl', 'salary budget', 5, 0, {
      organizationId: 'org-1',
      callerRole: 'VIEWER',
    });

    assert.equal(viewerChunks.length, 0);
    assert.equal(vectorSearchCalled, false);

    const adminChunks = await service.retrieveChunks('kb-acl', 'salary budget', 5, 0, {
      organizationId: 'org-1',
      callerRole: 'ADMIN',
    });
    assert.equal(adminChunks.length, 1);
    assert.deepEqual(passedDocIdsToSearch, ['doc-secret']);
  });

  it('resolveWorkspaceLLMProvider falls back to decrypted Org Vault when customConfig is omitted', async () => {
    const { mockPrisma, mockVectorStore, mockConversations } = createMocks();
    const mockVault = {
      resolveDecryptedConfig: async (orgId?: string) =>
        orgId === 'org-vault'
          ? {
              llmConfig: {
                provider: 'openai' as const,
                apiKey: 'sk-vault-test-key-12345',
                model: 'gpt-4o-mini',
              },
              monthlyBudgetUsd: 50,
            }
          : null,
    } as unknown as VaultService;

    const service = new RagService(
      mockPrisma,
      mockVectorStore,
      mockConversations,
      undefined,
      mockVault,
    );

    const provider = await service.resolveWorkspaceLLMProvider(undefined, 'org-vault');
    assert.equal(provider.providerName, 'openai');
    assert.equal(provider.modelName, 'gpt-4o-mini');

    const fallbackProvider = await service.resolveWorkspaceLLMProvider(undefined, 'org-plain');
    assert.equal(fallbackProvider.providerName, 'mock');
  });

  it('enforces monthly workspace USD budget cap for paid providers while leaving mock unrestricted', async () => {
    const { mockPrisma, mockVectorStore, mockConversations } = createMocks();
    const mockVault = {
      resolveDecryptedConfig: async () => ({
        llmConfig: {
          provider: 'openai' as const,
          apiKey: 'sk-budget-test-123456',
          model: 'gpt-4o-mini',
        },
        monthlyBudgetUsd: 10.0,
      }),
    } as unknown as VaultService;

    let currentSpend = 10.25;
    const mockUsage = {
      getSummary: async () => ({
        organizationId: 'org-budget',
        windowDays: 30,
        totalMessages: 50,
        promptTokens: 1000,
        completionTokens: 500,
        totalTokens: 1500,
        estimatedCostUsd: currentSpend,
        avgLatencyMs: 200,
        avgGroundednessScore: 0.9,
      }),
    } as unknown as UsageService;

    const service = new RagService(
      mockPrisma,
      mockVectorStore,
      mockConversations,
      undefined,
      mockVault,
      mockUsage,
    );

    await assert.rejects(
      () => service.resolveWorkspaceLLMProvider(undefined, 'org-budget'),
      (err: unknown) =>
        err instanceof Error &&
        'getStatus' in err &&
        (err as { getStatus: () => number }).getStatus() === 402,
    );

    const mockOverride = await service.resolveWorkspaceLLMProvider(
      { provider: 'mock' },
      'org-budget',
    );
    assert.equal(mockOverride.providerName, 'mock');

    currentSpend = 4.5;
    const okProvider = await service.resolveWorkspaceLLMProvider(undefined, 'org-budget');
    assert.equal(okProvider.providerName, 'openai');
  });

  it('forwards KB embeddingProvider, embeddingModel, and embeddingDimensions to VectorStoreService and skips 384-dim pgvector when dims != 384', async () => {
    let passedEmbeddingOptions: Record<string, unknown> | undefined;
    let pgRawCalled = false;

    const mockPrisma = {
      knowledgeBase: {
        findFirst: async () => ({
          id: 'kb-1536',
          organizationId: 'org-1',
          systemPrompt: null,
          defaultTemperature: 0.2,
          publicShareToken: null,
          embeddingProvider: 'openai',
          embeddingModel: 'text-embedding-3-small',
          embeddingDimensions: 1536,
        }),
      },
      document: {
        findMany: async () => [{ id: 'doc-1', title: '1536-dim Spec' }],
      },
      $queryRaw: async () => {
        pgRawCalled = true;
        return [];
      },
    } as unknown as PrismaService;

    const mockVectorStore = {
      search: async (
        _kbId: string,
        _q: string,
        _topK: number,
        _docIds?: string[],
        embeddingOpts?: Record<string, unknown>,
      ) => {
        passedEmbeddingOptions = embeddingOpts;
        return [];
      },
      rerank: async (_q: string, docs: Array<{ id: string; score: number }>) => docs,
      embedText: async () => null,
    } as unknown as VectorStoreService;

    const mockConversations = {
      resolveOrCreate: async () => ({ conversationId: 'conv-1', history: [] }),
      appendTurn: async () => undefined,
    } as unknown as ConversationService;

    const service = new RagService(mockPrisma, mockVectorStore, mockConversations);
    await service.retrieveChunks('kb-1536', 'dimension test', 5, 0, {
      enableHybrid: false,
      organizationId: 'org-1',
    });

    assert.equal(passedEmbeddingOptions?.embeddingProvider, 'openai');
    assert.equal(passedEmbeddingOptions?.embeddingModel, 'text-embedding-3-small');
    assert.equal(passedEmbeddingOptions?.embeddingDimensions, 1536);
    assert.equal(pgRawCalled, false);
  });
});

