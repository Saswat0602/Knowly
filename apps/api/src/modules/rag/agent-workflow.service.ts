import {
  BadGatewayException,
  HttpException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import {
  AgentWorkflowRunner,
  computeGroundednessScore,
  ILLMProvider,
  TokenUsage,
} from '@knowly/ai-core';
import {
  AgentStepDTO,
  RagQueryResponseDTO,
  RagStreamEvent,
  TokenUsageDTO,
} from '@knowly/shared';
import { PrismaService } from '../prisma/prisma.service';
import { RagQueryDto } from './rag.dto';
import { RagService } from './rag.service';
import { ConversationService } from './conversation.service';
import { createKnowledgeAgentTools } from './tools/knowledge-tools.factory';
import { estimateTokenCostUsd } from '../usage/usage.service';
import { McpClientService } from '../mcp/mcp-client.service';

class AsyncEventQueue<T> {
  private readonly items: T[] = [];
  private readonly waiters: Array<(item: IteratorResult<T>) => void> = [];
  private closed = false;

  push(item: T): void {
    if (this.closed) return;
    const waiter = this.waiters.shift();
    if (waiter) {
      waiter({ value: item, done: false });
    } else {
      this.items.push(item);
    }
  }

  close(): void {
    this.closed = true;
    while (this.waiters.length > 0) {
      const waiter = this.waiters.shift();
      waiter?.({ value: undefined as unknown as T, done: true });
    }
  }

  async *[Symbol.asyncIterator](): AsyncIterableIterator<T> {
    while (true) {
      if (this.items.length > 0) {
        const next = this.items.shift();
        if (next !== undefined) yield next;
        continue;
      }
      if (this.closed) return;
      const res = await new Promise<IteratorResult<T>>((resolve) => {
        this.waiters.push(resolve);
      });
      if (res.done) return;
      yield res.value;
    }
  }
}

/**
 * Orchestrates Module 4 Autonomous Agentic Workflows:
 * multi-step query planning, parallel tool calling, Corrective RAG grading,
 * and real-time step streaming to the Studio UI.
 */
@Injectable()
export class AgentWorkflowService {
  private readonly logger = new Logger(AgentWorkflowService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ragService: RagService,
    private readonly conversations: ConversationService,
    @Optional() private readonly mcpClient?: McpClientService,
  ) {}

  private async buildTools(dto: RagQueryDto, organizationId?: string) {
    const baseTools = createKnowledgeAgentTools({
      knowledgeBaseId: dto.knowledgeBaseId,
      organizationId,
      documentIds: dto.documentIds,
      enableHybrid: dto.enableHybrid,
      enableReranking: dto.enableReranking,
      defaultTopK: dto.topK ?? 5,
      minScore: dto.minScore ?? 0.0,
      prisma: this.prisma,
      retrieveChunks: (kbId, q, topK, minScore, opts) =>
        this.ragService.retrieveChunks(kbId, q, topK, minScore, opts),
    });
    const externalTools = this.mcpClient
      ? await this.mcpClient.loadAgentToolsForWorkspace(organizationId)
      : [];
    return [...baseTools, ...externalTools];
  }

  async executeQuery(
    dto: RagQueryDto,
    organizationId?: string,
    userId?: string,
  ): Promise<RagQueryResponseDTO> {
    const startTime = Date.now();
    await this.ragService.verifyKnowledgeBaseAccess(dto.knowledgeBaseId, organizationId);
    const provider = this.ragService.resolveLLMProvider(dto.llmConfig);

    const { conversationId, history } = await this.conversations.resolveOrCreate({
      conversationId: dto.conversationId,
      persistConversation: dto.persistConversation,
      knowledgeBaseId: dto.knowledgeBaseId,
      organizationId,
      userId,
      initialQuery: dto.query,
      inlineHistory: dto.history,
    });

    const tools = await this.buildTools(dto, organizationId);
    const runner = new AgentWorkflowRunner(provider);
    const workflow = await runner.run({
      query: dto.query,
      history,
      tools,
      maxSteps: dto.maxAgentSteps ?? 3,
      topK: dto.topK ?? 5,
    });

    try {
      const completion = await provider.chatCompletion(workflow.synthesisMessages, {
        temperature: 0.2,
        maxTokens: 1400,
      });

      const latencyMs = Date.now() - startTime;
      const modelUsed = `${provider.providerName}/${provider.modelName}`;
      const groundednessScore = computeGroundednessScore(completion.content, workflow.citations);
      const estimatedCostUsd = estimateTokenCostUsd(
        completion.usage.promptTokens,
        completion.usage.completionTokens,
        modelUsed,
      );
      const tokensUsed: TokenUsageDTO = { ...completion.usage, estimatedCostUsd };

      await this.conversations.appendTurn({
        conversationId,
        userQuery: dto.query,
        assistantAnswer: completion.content,
        citations: workflow.citations,
        agentSteps: workflow.steps,
        executionMode: 'agent',
        modelUsed,
        groundednessScore,
        latencyMs,
        tokensUsed,
        estimatedCostUsd,
      });

      return {
        answer: completion.content,
        citations: workflow.citations,
        latencyMs,
        executionMode: 'agent',
        modelUsed,
        conversationId,
        agentSteps: workflow.steps,
        groundednessScore,
        tokensUsed,
        estimatedCostUsd,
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
  ): AsyncIterable<RagStreamEvent> {
    const startTime = Date.now();
    let provider: ILLMProvider;
    let conversationId: string | undefined;
    let history: Awaited<ReturnType<ConversationService['resolveOrCreate']>>['history'];

    try {
      await this.ragService.verifyKnowledgeBaseAccess(dto.knowledgeBaseId, organizationId);
      provider = this.ragService.resolveLLMProvider(dto.llmConfig);
      const resolved = await this.conversations.resolveOrCreate({
        conversationId: dto.conversationId,
        persistConversation: dto.persistConversation,
        knowledgeBaseId: dto.knowledgeBaseId,
        organizationId,
        userId,
        initialQuery: dto.query,
        inlineHistory: dto.history,
      });
      conversationId = resolved.conversationId;
      history = resolved.history;
    } catch (prepErr) {
      const message = prepErr instanceof Error ? prepErr.message : 'Invalid Agent RAG configuration';
      yield { type: 'error', message };
      return;
    }

    const modelUsed = `${provider.providerName}/${provider.modelName}`;
    yield { type: 'meta', conversationId, executionMode: 'agent', modelUsed };

    const queue = new AsyncEventQueue<RagStreamEvent>();
    const runner = new AgentWorkflowRunner(provider);

    const tools = await this.buildTools(dto, organizationId);
    const workflowPromise = runner
      .run({
        query: dto.query,
        history,
        tools,
        maxSteps: dto.maxAgentSteps ?? 3,
        topK: dto.topK ?? 5,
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

    let workflow: Awaited<typeof workflowPromise>;
    try {
      workflow = await workflowPromise;
    } catch (agentErr) {
      const message = agentErr instanceof Error ? agentErr.message : 'Agent workflow failed';
      yield { type: 'error', message };
      return;
    }

    yield { type: 'citations', citations: workflow.citations };

    let fullAnswer = '';
    let reportedUsage: TokenUsage | undefined;
    try {
      for await (const token of provider.streamChatCompletion(workflow.synthesisMessages, {
        temperature: 0.2,
        maxTokens: 1400,
        onUsage: (usage) => {
          reportedUsage = usage;
        },
      })) {
        fullAnswer += token;
        yield { type: 'token', token };
      }
    } catch (streamErr) {
      const message = this.ragService.formatProviderError(provider.providerName, streamErr);
      this.logger.error(message);
      yield { type: 'error', message };
      return;
    }

    const latencyMs = Date.now() - startTime;
    const groundednessScore = computeGroundednessScore(fullAnswer, workflow.citations);
    const tokensUsed: TokenUsageDTO = this.ragService.resolveStreamingUsage(
      workflow.synthesisMessages,
      fullAnswer,
      modelUsed,
      reportedUsage,
    );
    const estimatedCostUsd = tokensUsed.estimatedCostUsd ?? 0;

    await this.conversations.appendTurn({
      conversationId,
      userQuery: dto.query,
      assistantAnswer: fullAnswer,
      citations: workflow.citations,
      agentSteps: workflow.steps,
      executionMode: 'agent',
      modelUsed,
      groundednessScore,
      latencyMs,
      tokensUsed,
      estimatedCostUsd,
    });

    yield {
      type: 'done',
      latencyMs,
      conversationId,
      groundednessScore,
      executionMode: 'agent',
      modelUsed,
      tokensUsed,
      estimatedCostUsd,
    };
  }
}

