import { BadGatewayException, HttpException, Injectable, Logger } from '@nestjs/common';
import {
  DeepResearchGraphRunner,
  DeepResearchKbHit,
  DeepResearchResult,
  TavilyWebSearchClient,
} from '@knowly/ai-core';
import {
  AgentStepDTO,
  RagQueryResponseDTO,
  RagStreamEvent,
  TokenUsageDTO,
} from '@knowly/shared';
import { PrismaService } from '../prisma/prisma.service';
import { estimateTokenCostUsd } from '../usage/usage.service';
import { AsyncEventQueue } from './async-event-queue';
import { ConversationService } from './conversation.service';
import { RagQueryDto } from './rag.dto';
import { RagService } from './rag.service';

/**
 * Orchestrates P2 Deep Research mode: cyclic KB + opt-in Web research with
 * contradiction detection and deterministic claim/URL verification.
 */
@Injectable()
export class DeepResearchService {
  private readonly logger = new Logger(DeepResearchService.name);
  private readonly webSearchClient = new TavilyWebSearchClient();

  constructor(
    private readonly prisma: PrismaService,
    private readonly ragService: RagService,
    private readonly conversations: ConversationService,
  ) {}

  private async lookupSourceUrls(documentIds: string[]): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    if (documentIds.length === 0 || !this.prisma.document?.findMany) {
      return map;
    }

    try {
      const rows = await this.prisma.document.findMany({
        where: { id: { in: Array.from(new Set(documentIds)) } },
        select: { id: true, sourceUrl: true },
      });
      for (const row of rows) {
        if (typeof row.sourceUrl === 'string' && row.sourceUrl.trim()) {
          map.set(row.id, row.sourceUrl.trim());
        }
      }
    } catch {
      // Fall back cleanly to kb://<docId>
    }
    return map;
  }

  private buildKbSearcher(
    dto: RagQueryDto,
    organizationId?: string,
    callerRole?: string,
  ): (query: string) => Promise<DeepResearchKbHit[]> {
    return async (query: string) => {
      const chunks = await this.ragService.retrieveChunks(
        dto.knowledgeBaseId,
        query,
        dto.topK ?? 6,
        dto.minScore ?? 0.0,
        {
          enableHybrid: dto.enableHybrid ?? true,
          enableReranking: dto.enableReranking ?? true,
          documentIds: dto.documentIds,
          organizationId,
          callerRole,
        },
      );
      const sourceUrls = await this.lookupSourceUrls(chunks.map((c) => c.documentId));
      return chunks.map((chunk) => ({
        chunk,
        sourceUrl: sourceUrls.get(chunk.documentId) ?? `kb://${chunk.documentId}`,
      }));
    };
  }

  private buildTokenUsage(result: DeepResearchResult, modelUsed: string): TokenUsageDTO {
    const estimatedCostUsd = estimateTokenCostUsd(
      result.usage.promptTokens,
      result.usage.completionTokens,
      modelUsed,
    );
    return {
      ...result.usage,
      estimatedCostUsd,
    };
  }

  async executeQuery(
    dto: RagQueryDto,
    organizationId?: string,
    userId?: string,
    callerRole?: string,
  ): Promise<RagQueryResponseDTO> {
    const startTime = Date.now();
    const kb = await this.ragService.verifyKnowledgeBaseAccess(dto.knowledgeBaseId, organizationId);
    const provider = await this.ragService.resolveWorkspaceLLMProvider(dto.llmConfig, organizationId);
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

    try {
      const runner = new DeepResearchGraphRunner(provider);
      const result = await runner.run({
        query: dto.query,
        history,
        systemPrompt: kb?.systemPrompt ?? undefined,
        maxIterations: Math.min(dto.maxAgentSteps ?? 3, 4),
        enableWebSearch: dto.enableWebSearch ?? true,
        searchKb: this.buildKbSearcher(dto, organizationId, callerRole),
        webSearch: (q) => this.webSearchClient.search(q),
      });

      const latencyMs = Date.now() - startTime;
      const tokensUsed = this.buildTokenUsage(result, modelUsed);

      await this.conversations.appendTurn({
        conversationId,
        userQuery: dto.query,
        assistantAnswer: result.markdownAnswer,
        citations: result.citations,
        agentSteps: result.steps,
        researchReport: result.report,
        executionMode: 'deep_research',
        modelUsed,
        groundednessScore: result.report.verificationScore,
        latencyMs,
        tokensUsed,
        estimatedCostUsd: tokensUsed.estimatedCostUsd,
      });

      return {
        answer: result.markdownAnswer,
        citations: result.citations,
        latencyMs,
        executionMode: 'deep_research',
        modelUsed,
        conversationId,
        agentSteps: result.steps,
        researchReport: result.report,
        groundednessScore: result.report.verificationScore,
        tokensUsed,
        estimatedCostUsd: tokensUsed.estimatedCostUsd,
        knowledgeBaseId: dto.knowledgeBaseId,
      };
    } catch (err) {
      if (err instanceof HttpException) throw err;
      const message = this.ragService.formatProviderError(provider.providerName, err);
      this.logger.error(message);
      throw new BadGatewayException(message);
    }
  }

  async *streamQuery(
    dto: RagQueryDto,
    organizationId?: string,
    userId?: string,
    callerRole?: string,
  ): AsyncIterable<RagStreamEvent> {
    const startTime = Date.now();
    let provider;
    let kbSystemPrompt: string | undefined;

    try {
      const kb = await this.ragService.verifyKnowledgeBaseAccess(dto.knowledgeBaseId, organizationId);
      kbSystemPrompt = kb?.systemPrompt ?? undefined;
      provider = await this.ragService.resolveWorkspaceLLMProvider(dto.llmConfig, organizationId);
    } catch (err) {
      yield {
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed initializing Deep Research provider',
      };
      return;
    }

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

    yield { type: 'meta', conversationId, executionMode: 'deep_research', modelUsed };

    const queue = new AsyncEventQueue<RagStreamEvent>();
    const runner = new DeepResearchGraphRunner(provider);
    const runPromise = runner
      .run({
        query: dto.query,
        history,
        systemPrompt: kbSystemPrompt,
        maxIterations: Math.min(dto.maxAgentSteps ?? 3, 4),
        enableWebSearch: dto.enableWebSearch ?? true,
        searchKb: this.buildKbSearcher(dto, organizationId, callerRole),
        webSearch: (q) => this.webSearchClient.search(q),
        callbacks: {
          onStep: (step: AgentStepDTO) => {
            queue.push({ type: 'agent_step', step });
          },
        },
      })
      .finally(() => queue.close());

    for await (const event of queue) {
      yield event;
    }

    let result: DeepResearchResult;
    try {
      result = await runPromise;
    } catch (err) {
      yield {
        type: 'error',
        message: err instanceof Error ? err.message : 'Deep Research workflow failed',
      };
      return;
    }

    yield { type: 'citations', citations: result.citations };
    yield { type: 'research_report', report: result.report };

    const chunkSize = 36;
    for (let i = 0; i < result.markdownAnswer.length; i += chunkSize) {
      yield { type: 'token', token: result.markdownAnswer.slice(i, i + chunkSize) };
    }

    const latencyMs = Date.now() - startTime;
    const tokensUsed = this.buildTokenUsage(result, modelUsed);

    await this.conversations.appendTurn({
      conversationId,
      userQuery: dto.query,
      assistantAnswer: result.markdownAnswer,
      citations: result.citations,
      agentSteps: result.steps,
      researchReport: result.report,
      executionMode: 'deep_research',
      modelUsed,
      groundednessScore: result.report.verificationScore,
      latencyMs,
      tokensUsed,
      estimatedCostUsd: tokensUsed.estimatedCostUsd,
    });

    yield {
      type: 'done',
      latencyMs,
      conversationId,
      groundednessScore: result.report.verificationScore,
      executionMode: 'deep_research',
      modelUsed,
      tokensUsed,
      estimatedCostUsd: tokensUsed.estimatedCostUsd,
      researchReport: result.report,
    };
  }
}

