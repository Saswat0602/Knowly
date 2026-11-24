import { Injectable, Logger } from '@nestjs/common';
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

interface PythonSearchResult {
  id: string;
  content: string;
  metadata: {
    document_id?: string;
    documentId?: string;
    chunk_index?: number;
    chunkIndex?: number;
    page_number?: number;
    pageNumber?: number;
    token_count?: number;
    tokenCount?: number;
    [key: string]: unknown;
  };
  score: number;
}

@Injectable()
export class RagService {
  private readonly logger = new Logger(RagService.name);
  private readonly llmProvider: ILLMProvider;
  private readonly contextBuilder = new ContextBuilder();
  private readonly pythonRagUrl = process.env.RAG_SERVICE_URL || 'http://localhost:8001/api/v1';

  private isValidApiKey(key?: string): boolean {
    if (!key) return false;
    const clean = key.trim();
    if (!clean || clean.includes('placeholder') || clean.includes('your_') || clean.length < 10) {
      return false;
    }
    return true;
  }

  constructor(private readonly prisma: PrismaService) {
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
    if (customConfig && customConfig.provider && this.isValidApiKey(customConfig.apiKey)) {
      this.logger.log(
        `⚡ Using UI-configured LLM provider: ${customConfig.provider} (model: ${customConfig.model || 'default'})`,
      );
      return createDynamicLLMProvider({
        provider: customConfig.provider,
        apiKey: customConfig.apiKey,
        model: customConfig.model,
        baseURL: customConfig.baseURL,
      });
    }
    return this.llmProvider;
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
    let rawResults: PythonSearchResult[] = [];

    // 1. Query Python RAG Service (ChromaDB)
    try {
      const response = await fetch(`${this.pythonRagUrl}/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          knowledge_base_id: knowledgeBaseId,
          query,
          top_k: topK,
        }),
      });

      if (response.ok) {
        const data = (await response.json()) as { results?: PythonSearchResult[] };
        rawResults = data.results ?? [];
      } else {
        this.logger.warn(`Chroma search returned status ${response.status}. Using database fallback.`);
      }
    } catch (err) {
      this.logger.warn(`Python RAG service unreachable (${err instanceof Error ? err.message : err}). Falling back to database chunks.`);
    }

    // 2. Fallback to PostgreSQL DocumentChunks if Chroma is empty or unreachable
    if (rawResults.length === 0) {
      const dbChunks = await this.prisma.documentChunk.findMany({
        where: {
          document: { knowledgeBaseId },
        },
        take: topK,
        orderBy: { createdAt: 'desc' },
      });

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

    // 3. Execute LLM completion
    const messages: ChatMessage[] = [
      { role: 'system', content: RAG_SYSTEM_PROMPT },
      { role: 'user', content: formatRagUserMessage(dto.query, contextText) },
    ];

    // 3. Execute LLM completion with fallback
    let completionContent = '';
    let usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    const provider = this.resolveLLMProvider(dto.llmConfig);

    try {
      const completion = await provider.chatCompletion(messages, {
        temperature: 0.2,
        maxTokens: 1000,
      });
      completionContent = completion.content;
      usage = completion.usage;
    } catch (llmErr) {
      this.logger.warn(
        `Primary LLM provider failed (${llmErr instanceof Error ? llmErr.message : llmErr}). Falling back to MockAIProvider.`,
      );
      const fallback = new MockAIProvider();
      const completion = await fallback.chatCompletion(messages);
      completionContent = completion.content;
      usage = completion.usage;
    }

    const latencyMs = Date.now() - startTime;

    return {
      answer: completionContent,
      citations: citations as RagCitationDTO[],
      latencyMs,
      tokensUsed: usage,
      knowledgeBaseId: dto.knowledgeBaseId,
    };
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

    // 3. Stream tokens from LLM with automatic fallback
    const messages: ChatMessage[] = [
      { role: 'system', content: RAG_SYSTEM_PROMPT },
      { role: 'user', content: formatRagUserMessage(dto.query, contextText) },
    ];
    const provider = this.resolveLLMProvider(dto.llmConfig);

    try {
      for await (const token of provider.streamChatCompletion(messages, {
        temperature: 0.2,
        maxTokens: 1000,
      })) {
        yield { type: 'token', token };
      }
    } catch (streamErr) {
      this.logger.warn(
        `Primary LLM streaming failed (${streamErr instanceof Error ? streamErr.message : streamErr}). Falling back to MockAIProvider.`,
      );
      const fallback = new MockAIProvider();
      for await (const token of fallback.streamChatCompletion(messages)) {
        yield { type: 'token', token };
      }
    }

    const latencyMs = Date.now() - startTime;
    yield { type: 'done', latencyMs };
  }
}
