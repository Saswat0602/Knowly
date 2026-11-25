import {
  Injectable,
  Logger,
  BadRequestException,
  BadGatewayException,
  HttpException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  ContextBuilder,
  RAG_SYSTEM_PROMPT,
  formatRagUserMessage,
  RetrievedChunk,
} from '@knowly/rag';
import {
  OpenAIProvider,
  OpenRouterProvider,
  MockAIProvider,
  createDynamicLLMProvider,
  ILLMProvider,
  ChatMessage,
} from '@knowly/ai-core';
import {
  RagQueryResponseDTO,
  RagCitationDTO,
  RagStreamEvent,
  UserLLMConfigDTO,
} from '@knowly/shared';
import { RagQueryDto } from './rag.dto';
import { VectorStoreService, VectorSearchResult } from './vector-store.service';

@Injectable()
export class RagService {
  private readonly logger = new Logger(RagService.name);
  private readonly llmProvider: ILLMProvider;
  private readonly contextBuilder = new ContextBuilder();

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
  ) {
    const openRouterApiKey = process.env.OPENROUTER_API_KEY;
    const openAiApiKey = process.env.OPENAI_API_KEY;

    if (this.isValidApiKey(openRouterApiKey)) {
      const model = process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct';
      this.logger.log(`🌐 OpenRouter API key detected. Initializing OpenRouterProvider with model: ${model}`);
      this.llmProvider = new OpenRouterProvider({
        apiKey: openRouterApiKey,
        model,
      });
    } else if (this.isValidApiKey(openAiApiKey)) {
      this.logger.log('🔑 OpenAI API key detected. Initializing OpenAIProvider (gpt-4o-mini).');
      this.llmProvider = new OpenAIProvider({
        apiKey: openAiApiKey,
        chatModel: process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini',
      });
    } else {
      this.logger.log('⚡ Using zero-cost MockAIProvider for local development (no live API key found in .env).');
      this.llmProvider = new MockAIProvider();
    }
  }

  /**
   * Resolves the LLM provider to use for a request.
   * Prioritizes user credentials configured dynamically in the UI.
   */
  private resolveLLMProvider(customConfig?: UserLLMConfigDTO): ILLMProvider {
    if (!customConfig || !customConfig.provider) {
      return this.llmProvider;
    }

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

  private formatProviderError(providerName: string, err: unknown): string {
    const rawMsg = err instanceof Error ? err.message : String(err);
    return `[${providerName}] LLM request failed: ${rawMsg}`;
  }

  /**
   * Retrieves semantically relevant chunks from ChromaDB (via Python RAG Service)
   * and enriches them with authoritative document metadata from PostgreSQL.
   */
  async retrieveChunks(
    knowledgeBaseId: string,
    query: string,
    topK = 5,
    minScore = 0.0,
  ): Promise<RetrievedChunk[]> {
    // 1. Query Python RAG Service (ChromaDB)
    const chromaResults = await this.vectorStore.search(knowledgeBaseId, query, topK);
    let rawResults: VectorSearchResult[] = chromaResults ?? [];

    // 2. Fallback to PostgreSQL DocumentChunks if Chroma service is unreachable or collection has no vectors yet
    if (chromaResults === null || rawResults.length === 0) {
      const dbChunks = await this.prisma.documentChunk.findMany({
        where: {
          document: { knowledgeBaseId },
        },
        take: topK,
        orderBy: { createdAt: 'desc' },
      });

      if (dbChunks.length > 0 && chromaResults === null) {
        this.logger.warn(`Using PostgreSQL chunk fallback for KB ${knowledgeBaseId} because ChromaDB search was unavailable.`);
      }

      rawResults = dbChunks.map((c) => ({
        id: c.id,
        content: c.content,
        metadata: {
          document_id: c.documentId,
          chunk_index: c.chunkIndex,
          page_number: c.pageNumber ?? 1,
          token_count: c.tokenCount,
        },
        score: 0.75, // Reasonable default for fallback matches
      }));
    }

    // Filter by minimum score
    const filtered = rawResults.filter((r) => r.score >= minScore);

    // 3. Batch resolve document titles from PostgreSQL
    const docIds = Array.from(
      new Set(
        filtered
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

    // 4. Enrich chunks
    return filtered.map((r, idx) => {
      const docId = r.metadata.document_id || r.metadata.documentId || '';
      const docTitle = docMap.get(docId) || 'Document';
      const chunkIdx = r.metadata.chunk_index ?? r.metadata.chunkIndex ?? idx;
      const pageNum = r.metadata.page_number ?? r.metadata.pageNumber;
      const tokenCount = r.metadata.token_count ?? r.metadata.tokenCount ?? Math.ceil(r.content.length / 4);

      return {
        id: r.id,
        documentId: docId,
        documentTitle: docTitle,
        content: r.content,
        score: r.score,
        metadata: {
          chunkIndex: chunkIdx,
          pageNumber: pageNum,
          tokenCount,
        },
      };
    });
  }

  /**
   * Execute standard non-streaming RAG query.
   */
  async query(dto: RagQueryDto): Promise<RagQueryResponseDTO> {
    const startTime = Date.now();

    // 1. Retrieve enriched chunks
    const chunks = await this.retrieveChunks(
      dto.knowledgeBaseId,
      dto.query,
      dto.topK,
      dto.minScore,
    );

    // 2. Build structured prompt context and citations
    const { contextText, citations } = this.contextBuilder.build(chunks);

    // 3. Execute LLM completion (surface real provider errors instead of silently mocking)
    const messages: ChatMessage[] = [
      { role: 'system', content: RAG_SYSTEM_PROMPT },
      { role: 'user', content: formatRagUserMessage(dto.query, contextText) },
    ];

    const provider = this.resolveLLMProvider(dto.llmConfig);

    try {
      const completion = await provider.chatCompletion(messages, {
        temperature: 0.2,
        maxTokens: 1000,
      });

      return {
        answer: completion.content,
        citations: citations as RagCitationDTO[],
        latencyMs: Date.now() - startTime,
        tokensUsed: completion.usage,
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
  async *streamQuery(dto: RagQueryDto): AsyncIterable<RagStreamEvent> {
    const startTime = Date.now();

    // 1. Retrieve chunks
    const chunks = await this.retrieveChunks(
      dto.knowledgeBaseId,
      dto.query,
      dto.topK,
      dto.minScore,
    );

    // 2. Build context & citations
    const { contextText, citations } = this.contextBuilder.build(chunks);

    // Immediately send citations to client so UI can render source chips
    yield {
      type: 'citations',
      citations: citations as RagCitationDTO[],
    };

    // 3. Stream tokens from LLM and surface provider errors to the UI
    const messages: ChatMessage[] = [
      { role: 'system', content: RAG_SYSTEM_PROMPT },
      { role: 'user', content: formatRagUserMessage(dto.query, contextText) },
    ];

    let provider: ILLMProvider;
    try {
      provider = this.resolveLLMProvider(dto.llmConfig);
    } catch (configErr) {
      const message = configErr instanceof Error ? configErr.message : 'Invalid LLM configuration';
      this.logger.warn(message);
      yield { type: 'error', message };
      return;
    }

    try {
      for await (const token of provider.streamChatCompletion(messages, {
        temperature: 0.2,
        maxTokens: 1000,
      })) {
        yield { type: 'token', token };
      }
    } catch (streamErr) {
      const message = this.formatProviderError(provider.providerName, streamErr);
      this.logger.error(message);
      yield { type: 'error', message };
      return;
    }

    const latencyMs = Date.now() - startTime;
    yield { type: 'done', latencyMs };
  }
}
