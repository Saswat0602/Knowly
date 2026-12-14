import {
  Injectable,
  Logger,
  Optional,
  BadRequestException,
  BadGatewayException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@knowly/database';
import { PrismaService } from '../prisma/prisma.service';
import {
  ContextBuilder,
  RAG_SYSTEM_PROMPT,
  QUERY_REWRITE_SYSTEM_PROMPT,
  formatRagUserMessage,
  formatQueryRewritePrompt,
  rewriteQueryWithHistoryFallback,
  evaluateGroundedResponse,
  RetrievedChunk,
  fuseHybridResults,
  LexicalBoostReranker,
  OpenAIProvider,
  OpenRouterProvider,
  MockAIProvider,
  ResilientLLMProvider,
  createDynamicLLMProvider,
  ILLMProvider,
  ChatMessage,
} from '@knowly/ai-core';
import {
  RagQueryResponseDTO,
  RagCitationDTO,
  RagStreamEvent,
  StageLatenciesDTO,
  TokenUsageDTO,
  UserLLMConfigDTO,
  ConversationHistoryTurn,
} from '@knowly/shared';
import { RagQueryDto } from './rag.dto';
import { VectorStoreService, VectorSearchResult } from './vector-store.service';
import { ConversationService } from './conversation.service';
import { RagCacheService } from './rag-cache.service';
import { VaultService } from '../vault/vault.service';
import { estimateTokenCostUsd, UsageService } from '../usage/usage.service';
import { MetricsService } from '../metrics/metrics.service';
import type { TokenUsage } from '@knowly/ai-core';

export interface RetrieveOptions {
  enableHybrid?: boolean;
  enableReranking?: boolean;
  documentIds?: string[];
  organizationId?: string;
  callerRole?: string;
  timings?: { retrievalMs?: number; rerankMs?: number };
}

interface RawPgChunkRow {
  id: string;
  document_id: string;
  chunk_index: number;
  content: string;
  token_count: number;
  page_number: number | null;
  metadata: Record<string, unknown> | null;
  score: number;
}

@Injectable()
export class RagService {
  private readonly logger = new Logger(RagService.name);
  private readonly llmProvider: ILLMProvider;
  private readonly contextBuilder = new ContextBuilder();
  private readonly reranker = new LexicalBoostReranker();

  private isValidApiKey(key?: string): boolean {
    if (!key) return false;
    const clean = key.trim();
    if (!clean || clean.includes('placeholder') || clean.includes('your_') || clean.length < 10) {
      return false;
    }
    return true;
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly vectorStore: VectorStoreService,
    private readonly conversations: ConversationService,
    @Optional() private readonly ragCache?: RagCacheService,
    @Optional() private readonly vaultService?: VaultService,
    @Optional() private readonly usageService?: UsageService,
    @Optional() private readonly metricsService?: MetricsService,
  ) {
    const openRouterApiKey = process.env.OPENROUTER_API_KEY;
    const openAiApiKey = process.env.OPENAI_API_KEY;

    if (this.isValidApiKey(openRouterApiKey)) {
      const model = process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct';
      this.logger.log(`🌐 OpenRouter API key detected. Initializing OpenRouterProvider with model: ${model}`);
      const primary = new OpenRouterProvider({
        apiKey: openRouterApiKey,
        model,
      });
      const fallbacks: ILLMProvider[] = this.isValidApiKey(openAiApiKey)
        ? [
            new OpenAIProvider({
              apiKey: openAiApiKey,
              chatModel: process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini',
            }),
          ]
        : [];
      this.llmProvider = this.wrapWithResilience(primary, fallbacks);
    } else if (this.isValidApiKey(openAiApiKey)) {
      this.logger.log('🔑 OpenAI API key detected. Initializing OpenAIProvider (gpt-4o-mini).');
      this.llmProvider = this.wrapWithResilience(
        new OpenAIProvider({
          apiKey: openAiApiKey,
          chatModel: process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini',
        }),
      );
    } else {
      this.logger.log('⚡ Using zero-cost MockAIProvider for local development (no live API key found in .env).');
      this.llmProvider = new MockAIProvider();
    }
  }

  private wrapWithResilience(primary: ILLMProvider, fallbacks: ILLMProvider[] = []): ILLMProvider {
    if (primary.providerName === 'mock' && fallbacks.length === 0) {
      return primary;
    }
    return new ResilientLLMProvider({
      primary,
      fallbacks,
      timeoutMs: Number(process.env.LLM_TIMEOUT_MS ?? 45_000),
      logger: (msg) => this.logger.warn(msg),
    });
  }

  private buildDynamicProvider(customConfig: UserLLMConfigDTO): ILLMProvider {
    if (customConfig.provider === 'mock') {
      return new MockAIProvider();
    }

    if (customConfig.provider === 'custom') {
      if (!customConfig.baseURL?.trim()) {
        throw new BadRequestException(
          'Custom / Local provider requires a Base URL (e.g. http://localhost:11434/v1).',
        );
      }
      this.logger.log(
        `⚡ Using UI-configured custom LLM endpoint: ${customConfig.baseURL} (model: ${customConfig.model || 'default'})`,
      );
      return createDynamicLLMProvider(customConfig);
    }

    if (!this.isValidApiKey(customConfig.apiKey)) {
      throw new BadRequestException(
        `A valid API key is required for provider "${customConfig.provider}".`,
      );
    }

    this.logger.log(
      `⚡ Using UI-configured LLM provider: ${customConfig.provider} (model: ${customConfig.model || 'default'})`,
    );
    return createDynamicLLMProvider(customConfig);
  }

  /**
   * Resolves the LLM provider to use for a request.
   * Prioritizes user credentials configured dynamically in the UI.
   */
  resolveLLMProvider(customConfig?: UserLLMConfigDTO): ILLMProvider {
    if (!customConfig || !customConfig.provider) {
      return this.llmProvider;
    }

    return this.wrapWithResilience(this.buildDynamicProvider(customConfig));
  }

  /**
   * Resolves LLM provider using priority:
   * (1) Explicit UI override -> (2) Decrypted Org Key Vault -> (3) .env / MockAIProvider,
   * and enforces monthly workspace USD budget caps prior to paid model calls.
   */
  async resolveWorkspaceLLMProvider(
    customConfig?: UserLLMConfigDTO,
    organizationId?: string,
  ): Promise<ILLMProvider> {
    const vaultEntry =
      organizationId && this.vaultService
        ? await this.vaultService.resolveDecryptedConfig(organizationId)
        : null;

    let resolved: ILLMProvider;
    if (customConfig?.provider) {
      const primary = this.buildDynamicProvider(customConfig);
      const vaultFallback =
        vaultEntry?.llmConfig?.provider &&
        vaultEntry.llmConfig.provider !== customConfig.provider &&
        vaultEntry.llmConfig.provider !== 'mock'
          ? [this.buildDynamicProvider(vaultEntry.llmConfig)]
          : [];
      resolved = this.wrapWithResilience(primary, vaultFallback);
    } else if (vaultEntry?.llmConfig?.provider) {
      resolved = this.resolveLLMProvider(vaultEntry.llmConfig);
    } else {
      resolved = this.llmProvider;
    }

    if (
      resolved.providerName !== 'mock' &&
      organizationId &&
      this.usageService &&
      vaultEntry?.monthlyBudgetUsd !== undefined
    ) {
      const summary = await this.usageService.getSummary(organizationId, 30);
      if (summary.estimatedCostUsd >= vaultEntry.monthlyBudgetUsd) {
        throw new HttpException(
          `Monthly workspace LLM budget cap ($${vaultEntry.monthlyBudgetUsd.toFixed(2)}) reached (30d spend: $${summary.estimatedCostUsd.toFixed(4)}). Increase monthlyBudgetUsd in Key Vault or switch to Mock provider.`,
          HttpStatus.PAYMENT_REQUIRED,
        );
      }
    }

    return resolved;
  }

  formatProviderError(providerName: string, err: unknown): string {
    this.metricsService?.recordLlmError(providerName);
    const rawMsg = err instanceof Error ? err.message : String(err);
    return `[${providerName}] LLM request failed: ${rawMsg}`;
  }

  async verifyKnowledgeBaseAccess(
    knowledgeBaseId: string,
    organizationId?: string,
  ): Promise<{
    id: string;
    organizationId: string;
    systemPrompt: string | null;
    defaultTemperature: number | null;
    publicShareToken: string | null;
    embeddingProvider?: string;
    embeddingModel?: string;
    embeddingDimensions?: number;
  }> {
    const kb = await this.prisma.knowledgeBase.findFirst({
      where: organizationId
        ? { id: knowledgeBaseId, organizationId }
        : { id: knowledgeBaseId },
      select: {
        id: true,
        organizationId: true,
        systemPrompt: true,
        defaultTemperature: true,
        publicShareToken: true,
        embeddingProvider: true,
        embeddingModel: true,
        embeddingDimensions: true,
      },
    });
    if (!kb) {
      throw new NotFoundException(`Knowledge base with ID ${knowledgeBaseId} not found`);
    }
    return kb;
  }

  private buildSystemPrompt(basePrompt: string, kbSystemPrompt?: string | null): string {
    const trimmed = kbSystemPrompt?.trim();
    if (!trimmed) return basePrompt;
    return `KNOWLEDGE BASE PERSONA:\n${trimmed}\n\n${basePrompt}`;
  }

  private async resolvePermittedDocumentIds(
    knowledgeBaseId: string,
    requestedDocIds?: string[],
    callerRole?: string,
  ): Promise<{ documentIds: string[] | undefined; shortCircuitEmpty: boolean }> {
    if (!callerRole) {
      return { documentIds: requestedDocIds, shortCircuitEmpty: false };
    }

    const permittedDocs = await this.prisma.document.findMany({
      where: {
        knowledgeBaseId,
        allowedRoles: { has: callerRole },
        ...(requestedDocIds && requestedDocIds.length > 0
          ? { id: { in: requestedDocIds } }
          : {}),
      },
      select: { id: true },
    });

    if (permittedDocs.length === 0) {
      return { documentIds: [], shortCircuitEmpty: true };
    }

    return {
      documentIds: permittedDocs.map((d) => d.id),
      shortCircuitEmpty: false,
    };
  }

  /**
   * Native PostgreSQL pgvector cosine similarity search fallback.
   */
  private async retrievePgVectorChunks(
    knowledgeBaseId: string,
    query: string,
    limit: number,
    documentIds?: string[],
    callerRole?: string,
  ): Promise<VectorSearchResult[]> {
    const queryEmbedding = await this.vectorStore.embedText(query);
    if (!queryEmbedding || queryEmbedding.length !== 384) {
      return [];
    }

    const vectorLiteral = `[${queryEmbedding.join(',')}]`;
    const docFilter =
      documentIds && documentIds.length > 0
        ? Prisma.sql`AND dc.document_id IN (${Prisma.join(documentIds)})`
        : Prisma.empty;
    const aclFilter = callerRole
      ? Prisma.sql`AND (${callerRole} = ANY(d.allowed_roles) OR cardinality(d.allowed_roles) = 0)`
      : Prisma.empty;

    const rows = await this.prisma.$queryRaw<RawPgChunkRow[]>`
      SELECT
        dc.id,
        dc.document_id,
        dc.chunk_index,
        dc.content,
        dc.token_count,
        dc.page_number,
        dc.metadata,
        GREATEST(0, 1 - (dc.embedding <=> ${vectorLiteral}::vector))::float AS score
      FROM document_chunks dc
      INNER JOIN documents d ON d.id = dc.document_id
      WHERE d.knowledge_base_id = ${knowledgeBaseId}
        AND dc.embedding IS NOT NULL
        ${aclFilter}
        ${docFilter}
      ORDER BY dc.embedding <=> ${vectorLiteral}::vector ASC
      LIMIT ${limit}
    `;

    return rows.map((r) => ({
      id: r.id,
      content: r.content,
      score: Number(Number(r.score).toFixed(4)),
      metadata: {
        ...(r.metadata ?? {}),
        document_id: r.document_id,
        chunk_index: r.chunk_index,
        page_number: r.page_number ?? 1,
        token_count: r.token_count,
      },
    }));
  }

  /**
   * PostgreSQL Full-Text Search (tsvector + ts_rank_cd) with exact token ILIKE fallback.
   */
  private async retrieveKeywordChunks(
    knowledgeBaseId: string,
    query: string,
    limit: number,
    documentIds?: string[],
    callerRole?: string,
  ): Promise<VectorSearchResult[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery) return [];

    const docFilter =
      documentIds && documentIds.length > 0
        ? Prisma.sql`AND dc.document_id IN (${Prisma.join(documentIds)})`
        : Prisma.empty;
    const aclFilter = callerRole
      ? Prisma.sql`AND (${callerRole} = ANY(d.allowed_roles) OR cardinality(d.allowed_roles) = 0)`
      : Prisma.empty;

    const ftsRows = await this.prisma.$queryRaw<RawPgChunkRow[]>`
      SELECT
        dc.id,
        dc.document_id,
        dc.chunk_index,
        dc.content,
        dc.token_count,
        dc.page_number,
        dc.metadata,
        ts_rank_cd(
          to_tsvector('english', dc.content),
          plainto_tsquery('english', ${cleanQuery})
        )::float AS score
      FROM document_chunks dc
      INNER JOIN documents d ON d.id = dc.document_id
      WHERE d.knowledge_base_id = ${knowledgeBaseId}
        AND to_tsvector('english', dc.content) @@ plainto_tsquery('english', ${cleanQuery})
        ${aclFilter}
        ${docFilter}
      ORDER BY score DESC
      LIMIT ${limit}
    `;

    if (ftsRows.length > 0) {
      const maxScore = Math.max(...ftsRows.map((r) => Number(r.score)), 0.0001);
      return ftsRows.map((r) => ({
        id: r.id,
        content: r.content,
        score: Number(Math.min(1, Number(r.score) / maxScore).toFixed(4)),
        metadata: {
          ...(r.metadata ?? {}),
          document_id: r.document_id,
          chunk_index: r.chunk_index,
          page_number: r.page_number ?? 1,
          token_count: r.token_count,
        },
      }));
    }

    // Exact substring token match fallback for identifiers/codes (e.g., AES-256, API keys, UUIDs)
    const tokens = cleanQuery
      .split(/\s+/)
      .map((t) => t.replace(/[^a-zA-Z0-9._-]/g, ''))
      .filter((t) => t.length >= 3)
      .slice(0, 4);

    if (tokens.length === 0) return [];

    const likeClauses = tokens.map((t) => Prisma.sql`dc.content ILIKE ${`%${t}%`}`);
    const combinedOr = Prisma.join(likeClauses, ' OR ');

    const likeRows = await this.prisma.$queryRaw<RawPgChunkRow[]>`
      SELECT
        dc.id,
        dc.document_id,
        dc.chunk_index,
        dc.content,
        dc.token_count,
        dc.page_number,
        dc.metadata,
        0.55::float AS score
      FROM document_chunks dc
      INNER JOIN documents d ON d.id = dc.document_id
      WHERE d.knowledge_base_id = ${knowledgeBaseId}
        AND (${combinedOr})
        ${aclFilter}
        ${docFilter}
      LIMIT ${limit}
    `;

    return likeRows.map((r) => ({
      id: r.id,
      content: r.content,
      score: Number(r.score),
      metadata: {
        ...(r.metadata ?? {}),
        document_id: r.document_id,
        chunk_index: r.chunk_index,
        page_number: r.page_number ?? 1,
        token_count: r.token_count,
      },
    }));
  }

  private mapRawToRetrievedChunks(
    rawResults: VectorSearchResult[],
    docMap: Map<string, string>,
  ): RetrievedChunk[] {
    return rawResults.map((r, idx) => {
      const docId = r.metadata.document_id || r.metadata.documentId || '';
      const docTitle = docMap.get(docId) || 'Document';
      const chunkIdx = r.metadata.chunk_index ?? r.metadata.chunkIndex ?? idx;
      const pageNum = r.metadata.page_number ?? r.metadata.pageNumber;
      const tokenCount =
        r.metadata.token_count ?? r.metadata.tokenCount ?? Math.ceil(r.content.length / 4);
      const rawParent = r.metadata.parentContent ?? r.metadata.parent_content;
      const parentContent =
        typeof rawParent === 'string' && rawParent.trim().length > 0 ? rawParent : undefined;
      const rawHeading = r.metadata.headingPath ?? r.metadata.heading_path;
      const headingPath = Array.isArray(rawHeading)
        ? rawHeading.filter((h): h is string => typeof h === 'string')
        : typeof rawHeading === 'string' && rawHeading.trim().length > 0
          ? rawHeading.split(' > ').map((s) => s.trim())
          : undefined;

      return {
        id: r.id,
        documentId: docId,
        documentTitle: docTitle,
        content: r.content,
        parentContent,
        score: r.score,
        metadata: {
          chunkIndex: chunkIdx,
          pageNumber: pageNum,
          tokenCount,
          headingPath,
          parentContent,
        },
      };
    });
  }

  /**
   * Hybrid RAG Retrieval: combines ChromaDB/pgvector semantic search with
   * PostgreSQL full-text keyword search via RRF and lexical boost reranking.
   */
  async retrieveChunks(
    knowledgeBaseId: string,
    query: string,
    topK = 5,
    minScore = 0.0,
    options?: RetrieveOptions,
  ): Promise<RetrievedChunk[]> {
    const kb = await this.verifyKnowledgeBaseAccess(knowledgeBaseId, options?.organizationId);
    const embeddingProvider = kb?.embeddingProvider ?? 'local';
    const embeddingModel = kb?.embeddingModel ?? 'all-MiniLM-L6-v2';
    const embeddingDimensions = kb?.embeddingDimensions ?? 384;

    let embeddingApiKey: string | undefined;
    if (embeddingProvider === 'openai' && kb?.organizationId && this.vaultService) {
      const vaultEntry = await this.vaultService
        .resolveDecryptedConfig(kb.organizationId)
        .catch(() => null);
      if (vaultEntry?.llmConfig?.provider === 'openai') {
        embeddingApiKey = vaultEntry.llmConfig.apiKey;
      }
    }

    const candidateK = Math.max(topK * 2, 10);
    const enableHybrid = options?.enableHybrid !== false;
    const enableReranking = options?.enableReranking !== false;
    const callerRole = options?.callerRole;
    const { documentIds, shortCircuitEmpty } = await this.resolvePermittedDocumentIds(
      knowledgeBaseId,
      options?.documentIds,
      callerRole,
    );

    if (shortCircuitEmpty) {
      if (options?.timings) {
        options.timings.retrievalMs = 0;
        options.timings.rerankMs = 0;
      }
      return [];
    }

    const retrievalStart = Date.now();
    // 1. Run semantic vector search (ChromaDB) and keyword FTS in parallel
    const [chromaResults, keywordRaw] = await Promise.all([
      this.vectorStore.search(knowledgeBaseId, query, candidateK, documentIds, {
        embeddingProvider,
        embeddingModel,
        embeddingDimensions,
        apiKey: embeddingApiKey,
      }),
      enableHybrid
        ? this.retrieveKeywordChunks(knowledgeBaseId, query, candidateK, documentIds, callerRole)
        : Promise.resolve([]),
    ]);

    let semanticRaw: VectorSearchResult[] = chromaResults ?? [];

    // 2. If ChromaDB returned empty or was unavailable, query pgvector in PostgreSQL directly (384-dim only)
    if (embeddingDimensions === 384 && (chromaResults === null || semanticRaw.length === 0)) {
      const pgVectorHits = await this.retrievePgVectorChunks(
        knowledgeBaseId,
        query,
        candidateK,
        documentIds,
        callerRole,
      );
      if (pgVectorHits.length > 0) {
        semanticRaw = pgVectorHits;
      }
    }

    // 3. Batch resolve document titles across all candidates
    const docIds = Array.from(
      new Set(
        [...semanticRaw, ...keywordRaw]
          .map((r) => r.metadata.document_id || r.metadata.documentId)
          .filter((id): id is string => Boolean(id)),
      ),
    );

    const docMap = new Map<string, string>();
    if (docIds.length > 0) {
      const docs = await this.prisma.document.findMany({
        where: { id: { in: docIds } },
        select: { id: true, title: true },
      });
      docs.forEach((d) => docMap.set(d.id, d.title));
    }

    const semanticChunks = this.mapRawToRetrievedChunks(semanticRaw, docMap);
    const keywordChunks = this.mapRawToRetrievedChunks(keywordRaw, docMap);

    // 4. Fuse via Reciprocal Rank Fusion (when hybrid enabled & keyword hits exist)
    let combined =
      enableHybrid && keywordChunks.length > 0
        ? fuseHybridResults(semanticChunks, keywordChunks)
        : semanticChunks;

    if (options?.timings) {
      options.timings.retrievalMs = Date.now() - retrievalStart;
    }

    // 5. Cross-encoder neural reranking (FlashRank) + lexical precision boost
    const rerankStart = Date.now();
    if (enableReranking && combined.length > 0) {
      const neuralRanked = await this.vectorStore.rerank(
        query,
        combined.map((c) => ({ id: c.id, content: c.content, score: c.score })),
      );
      if (neuralRanked && neuralRanked.length > 0) {
        const scoreMap = new Map(neuralRanked.map((r) => [r.id, r.score]));
        combined = combined.map((c) => {
          const crossScore = scoreMap.get(c.id);
          if (crossScore === undefined) return c;
          return {
            ...c,
            score: Number((crossScore * 0.65 + c.score * 0.35).toFixed(4)),
          };
        });
      }
      combined = await this.reranker.rerank(query, combined);
    }
    if (options?.timings) {
      options.timings.rerankMs = Date.now() - rerankStart;
    }

    return combined.filter((c) => c.score >= minScore).slice(0, topK);
  }

  private async resolveSearchQuery(
    rawQuery: string,
    history: ConversationHistoryTurn[],
    provider: ILLMProvider,
    enableQueryRewrite?: boolean,
  ): Promise<{ searchQuery: string; rewrittenQuery?: string }> {
    if (!history.length || enableQueryRewrite === false) {
      return { searchQuery: rawQuery };
    }

    if (provider.providerName === 'mock') {
      const rewritten = rewriteQueryWithHistoryFallback(history, rawQuery);
      return rewritten !== rawQuery.trim()
        ? { searchQuery: rewritten, rewrittenQuery: rewritten }
        : { searchQuery: rawQuery };
    }

    try {
      const rewriteCompletion = await provider.chatCompletion(
        [
          { role: 'system', content: QUERY_REWRITE_SYSTEM_PROMPT },
          { role: 'user', content: formatQueryRewritePrompt(history, rawQuery) },
        ],
        { temperature: 0, maxTokens: 120 },
      );
      const candidate = rewriteCompletion.content.trim().replace(/^["']|["']$/g, '');
      if (candidate && candidate.toLowerCase() !== rawQuery.trim().toLowerCase()) {
        return { searchQuery: candidate, rewrittenQuery: candidate };
      }
      return { searchQuery: rawQuery };
    } catch {
      const fallback = rewriteQueryWithHistoryFallback(history, rawQuery);
      return fallback !== rawQuery.trim()
        ? { searchQuery: fallback, rewrittenQuery: fallback }
        : { searchQuery: rawQuery };
    }
  }

  private async prepareRagTurn(
    dto: RagQueryDto,
    organizationId?: string,
    userId?: string,
    callerRole?: string,
  ): Promise<{
    provider: ILLMProvider;
    temperature: number;
    conversationId?: string;
    history: ConversationHistoryTurn[];
    rewrittenQuery?: string;
    citations: RagCitationDTO[];
    messages: ChatMessage[];
    stageLatencies: StageLatenciesDTO;
    cachedResult?: { hitType: 'exact' | 'semantic'; answer: string; citations: RagCitationDTO[]; groundednessScore: number; modelUsed: string; tokensUsed?: TokenUsageDTO; estimatedCostUsd?: number; stageLatencies?: StageLatenciesDTO };
  }> {
    const kb = await this.verifyKnowledgeBaseAccess(dto.knowledgeBaseId, organizationId);
    const temperature = kb?.defaultTemperature ?? 0.2;
    const provider = await this.resolveWorkspaceLLMProvider(dto.llmConfig, organizationId);
    const modelUsed = `${provider.providerName}/${provider.modelName}`;

    const { conversationId, history } = await this.conversations.resolveOrCreate({
      conversationId: dto.conversationId,
      persistConversation: dto.persistConversation,
      knowledgeBaseId: dto.knowledgeBaseId,
      organizationId,
      userId,
      initialQuery: dto.query,
      inlineHistory: dto.history,
    });

    if (history.length === 0 && this.ragCache) {
      const cached = await this.ragCache.get({
        knowledgeBaseId: dto.knowledgeBaseId,
        query: dto.query,
        topK: dto.topK,
        minScore: dto.minScore,
        enableHybrid: dto.enableHybrid,
        enableReranking: dto.enableReranking,
        documentIds: dto.documentIds,
        callerRole,
        modelUsed,
      });
      if (cached) {
        return {
          provider,
          temperature,
          conversationId,
          history,
          citations: cached.payload.citations,
          messages: [],
          stageLatencies: cached.payload.stageLatencies ?? {},
          cachedResult: {
            hitType: cached.hitType,
            ...cached.payload,
          },
        };
      }
    }

    const rewriteStart = Date.now();
    const { searchQuery, rewrittenQuery } = await this.resolveSearchQuery(
      dto.query,
      history,
      provider,
      dto.enableQueryRewrite,
    );
    const queryRewriteMs = Date.now() - rewriteStart;

    const timings: { retrievalMs?: number; rerankMs?: number } = {};
    const chunks = await this.retrieveChunks(
      dto.knowledgeBaseId,
      searchQuery,
      dto.topK,
      dto.minScore,
      {
        enableHybrid: dto.enableHybrid,
        enableReranking: dto.enableReranking,
        documentIds: dto.documentIds,
        organizationId,
        callerRole,
        timings,
      },
    );

    const { contextText, citations } = this.contextBuilder.build(chunks);
    const messages: ChatMessage[] = [
      { role: 'system', content: this.buildSystemPrompt(RAG_SYSTEM_PROMPT, kb?.systemPrompt) },
      ...history.slice(-6).map((turn) => ({ role: turn.role, content: turn.content })),
      { role: 'user', content: formatRagUserMessage(dto.query, contextText) },
    ];

    return {
      provider,
      temperature,
      conversationId,
      history,
      rewrittenQuery,
      citations: citations as RagCitationDTO[],
      messages,
      stageLatencies: {
        queryRewriteMs,
        retrievalMs: timings.retrievalMs ?? 0,
        rerankMs: timings.rerankMs ?? 0,
      },
    };
  }

  resolveStreamingUsage(
    messages: ChatMessage[],
    completionText: string,
    modelUsed: string,
    reportedUsage?: TokenUsage,
  ): TokenUsageDTO {
    if (reportedUsage && reportedUsage.totalTokens > 0) {
      return {
        ...reportedUsage,
        estimatedCostUsd: estimateTokenCostUsd(
          reportedUsage.promptTokens,
          reportedUsage.completionTokens,
          modelUsed,
        ),
      };
    }

    const promptChars = messages.reduce((sum, m) => sum + m.content.length, 0);
    const promptTokens = Math.max(1, Math.ceil(promptChars / 4));
    const completionTokens = Math.max(1, Math.ceil(completionText.length / 4));
    const totalTokens = promptTokens + completionTokens;
    return {
      promptTokens,
      completionTokens,
      totalTokens,
      estimatedCostUsd: estimateTokenCostUsd(promptTokens, completionTokens, modelUsed),
    };
  }

  /**
   * Execute standard non-streaming RAG query with multi-turn memory & groundedness scoring.
   */
  async query(
    dto: RagQueryDto,
    organizationId?: string,
    userId?: string,
    callerRole?: string,
  ): Promise<RagQueryResponseDTO> {
    const startTime = Date.now();
    const {
      provider,
      temperature,
      conversationId,
      history,
      rewrittenQuery,
      citations,
      messages,
      stageLatencies,
      cachedResult,
    } = await this.prepareRagTurn(dto, organizationId, userId, callerRole);

    if (cachedResult) {
      const latencyMs = Date.now() - startTime;
      await this.conversations.appendTurn({
        conversationId,
        userQuery: dto.query,
        assistantAnswer: cachedResult.answer,
        citations: cachedResult.citations,
        modelUsed: cachedResult.modelUsed,
        groundednessScore: cachedResult.groundednessScore,
        latencyMs,
        tokensUsed: cachedResult.tokensUsed,
        estimatedCostUsd: cachedResult.estimatedCostUsd,
        stageLatencies: cachedResult.stageLatencies,
      });

      return {
        answer: cachedResult.answer,
        citations: cachedResult.citations,
        latencyMs,
        executionMode: 'standard',
        modelUsed: cachedResult.modelUsed,
        conversationId,
        groundednessScore: cachedResult.groundednessScore,
        tokensUsed: cachedResult.tokensUsed,
        estimatedCostUsd: cachedResult.estimatedCostUsd,
        stageLatencies: cachedResult.stageLatencies,
        cacheHit: cachedResult.hitType,
        knowledgeBaseId: dto.knowledgeBaseId,
      };
    }

    try {
      const llmStart = Date.now();
      const completion = await provider.chatCompletion(messages, {
        temperature,
        maxTokens: 1000,
      });
      const llmMs = Date.now() - llmStart;

      const latencyMs = Date.now() - startTime;
      const modelUsed = `${provider.providerName}/${provider.modelName}`;
      const grounded = evaluateGroundedResponse(completion.content, citations);
      if (grounded.orphanedCitationIds.length > 0) {
        this.logger.warn(
          `Stripped orphaned citations [${grounded.orphanedCitationIds.join(', ')}] in RAG query`,
        );
      }
      const verifiedAnswer = grounded.cleanedAnswer;
      const groundednessScore = grounded.groundednessScore;
      const estimatedCostUsd = estimateTokenCostUsd(
        completion.usage.promptTokens,
        completion.usage.completionTokens,
        modelUsed,
      );
      const tokensUsed: TokenUsageDTO = { ...completion.usage, estimatedCostUsd };
      const fullLatencies: StageLatenciesDTO = { ...stageLatencies, llmMs };

      if (history.length === 0 && this.ragCache) {
        await this.ragCache.set(
          {
            knowledgeBaseId: dto.knowledgeBaseId,
            query: dto.query,
            topK: dto.topK,
            minScore: dto.minScore,
            enableHybrid: dto.enableHybrid,
            enableReranking: dto.enableReranking,
            documentIds: dto.documentIds,
            callerRole,
            modelUsed,
          },
          {
            answer: verifiedAnswer,
            citations,
            groundednessScore,
            modelUsed,
            executionMode: 'standard',
            tokensUsed,
            estimatedCostUsd,
            stageLatencies: fullLatencies,
          },
        );
      }

      await this.conversations.appendTurn({
        conversationId,
        userQuery: dto.query,
        rewrittenQuery,
        assistantAnswer: verifiedAnswer,
        citations,
        modelUsed,
        groundednessScore,
        latencyMs,
        tokensUsed,
        estimatedCostUsd,
        stageLatencies: fullLatencies,
      });

      return {
        answer: verifiedAnswer,
        citations,
        latencyMs,
        executionMode: 'standard',
        modelUsed,
        conversationId,
        rewrittenQuery,
        groundednessScore,
        tokensUsed,
        estimatedCostUsd,
        stageLatencies: fullLatencies,
        knowledgeBaseId: dto.knowledgeBaseId,
      };
    } catch (llmErr) {
      if (llmErr instanceof HttpException) throw llmErr;
      const message = this.formatProviderError(provider.providerName, llmErr);
      this.logger.error(message);
      throw new BadGatewayException(message);
    }
  }

  /**
   * Execute streaming RAG query via Server-Sent Events (SSE).
   */
  async *streamQuery(
    dto: RagQueryDto,
    organizationId?: string,
    userId?: string,
    callerRole?: string,
  ): AsyncIterable<RagStreamEvent> {
    const startTime = Date.now();

    let prepared: Awaited<ReturnType<RagService['prepareRagTurn']>>;
    try {
      prepared = await this.prepareRagTurn(dto, organizationId, userId, callerRole);
    } catch (prepErr) {
      const message = prepErr instanceof Error ? prepErr.message : 'Invalid RAG configuration';
      this.logger.warn(message);
      yield { type: 'error', message };
      return;
    }

    const {
      provider,
      temperature,
      conversationId,
      history,
      rewrittenQuery,
      citations,
      messages,
      stageLatencies,
      cachedResult,
    } = prepared;
    const modelUsed = `${provider.providerName}/${provider.modelName}`;

    if (cachedResult) {
      yield {
        type: 'meta',
        conversationId,
        executionMode: 'standard',
        modelUsed: cachedResult.modelUsed,
        cacheHit: cachedResult.hitType,
      };
      yield { type: 'citations', citations: cachedResult.citations };

      const chunkSize = 24;
      for (let i = 0; i < cachedResult.answer.length; i += chunkSize) {
        yield { type: 'token', token: cachedResult.answer.slice(i, i + chunkSize) };
      }

      const latencyMs = Date.now() - startTime;
      await this.conversations.appendTurn({
        conversationId,
        userQuery: dto.query,
        assistantAnswer: cachedResult.answer,
        citations: cachedResult.citations,
        modelUsed: cachedResult.modelUsed,
        groundednessScore: cachedResult.groundednessScore,
        latencyMs,
        tokensUsed: cachedResult.tokensUsed,
        estimatedCostUsd: cachedResult.estimatedCostUsd,
        stageLatencies: cachedResult.stageLatencies,
      });

      yield {
        type: 'done',
        latencyMs,
        conversationId,
        groundednessScore: cachedResult.groundednessScore,
        executionMode: 'standard',
        modelUsed: cachedResult.modelUsed,
        tokensUsed: cachedResult.tokensUsed,
        estimatedCostUsd: cachedResult.estimatedCostUsd,
        stageLatencies: cachedResult.stageLatencies,
        cacheHit: cachedResult.hitType,
      };
      return;
    }

    yield { type: 'meta', conversationId, rewrittenQuery, executionMode: 'standard', modelUsed };
    yield { type: 'citations', citations };

    let fullAnswer = '';
    let reportedUsage: TokenUsage | undefined;
    const llmStart = Date.now();
    try {
      for await (const token of provider.streamChatCompletion(messages, {
        temperature,
        maxTokens: 1000,
        onUsage: (usage) => {
          reportedUsage = usage;
        },
      })) {
        fullAnswer += token;
        yield { type: 'token', token };
      }
    } catch (streamErr) {
      const message = this.formatProviderError(provider.providerName, streamErr);
      this.logger.error(message);
      yield { type: 'error', message };
      return;
    }
    const llmMs = Date.now() - llmStart;

    const latencyMs = Date.now() - startTime;
    const grounded = evaluateGroundedResponse(fullAnswer, citations);
    if (grounded.orphanedCitationIds.length > 0) {
      this.logger.warn(
        `Stripped orphaned citations [${grounded.orphanedCitationIds.join(', ')}] in streamed RAG query`,
      );
    }
    const verifiedAnswer = grounded.cleanedAnswer;
    const groundednessScore = grounded.groundednessScore;
    const tokensUsed = this.resolveStreamingUsage(
      messages,
      verifiedAnswer,
      modelUsed,
      reportedUsage,
    );
    const fullLatencies: StageLatenciesDTO = { ...stageLatencies, llmMs };

    if (history.length === 0 && this.ragCache) {
      await this.ragCache.set(
        {
          knowledgeBaseId: dto.knowledgeBaseId,
          query: dto.query,
          topK: dto.topK,
          minScore: dto.minScore,
          enableHybrid: dto.enableHybrid,
          enableReranking: dto.enableReranking,
          documentIds: dto.documentIds,
          callerRole,
          modelUsed,
        },
        {
          answer: verifiedAnswer,
          citations,
          groundednessScore,
          modelUsed,
          executionMode: 'standard',
          tokensUsed,
          estimatedCostUsd: tokensUsed.estimatedCostUsd,
          stageLatencies: fullLatencies,
        },
      );
    }

    await this.conversations.appendTurn({
      conversationId,
      userQuery: dto.query,
      rewrittenQuery,
      assistantAnswer: verifiedAnswer,
      citations,
      modelUsed,
      groundednessScore,
      latencyMs,
      tokensUsed,
      estimatedCostUsd: tokensUsed.estimatedCostUsd,
      stageLatencies: fullLatencies,
    });

    yield {
      type: 'done',
      latencyMs,
      conversationId,
      groundednessScore,
      executionMode: 'standard',
      modelUsed,
      tokensUsed,
      estimatedCostUsd: tokensUsed.estimatedCostUsd,
      stageLatencies: fullLatencies,
    };
  }
}
