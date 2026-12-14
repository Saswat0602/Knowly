import {
  BadGatewayException,
  HttpException,
  Injectable,
  Logger,
  OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  AgentWorkflowResult,
  AgentWorkflowRunner,
  BaseCheckpointSaver,
  evaluateGroundedResponse,
  ILLMProvider,
  LangGraphExecutionOutcome,
  LangGraphWorkflowRunner,
  MemorySaver,
  TokenUsage,
} from '@knowly/ai-core';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { Pool } from 'pg';
import {
  AgentStepDTO,
  RagQueryResponseDTO,
  RagStreamEvent,
  TokenUsageDTO,
} from '@knowly/shared';
import { PrismaService } from '../prisma/prisma.service';
import { RagQueryDto, RagResumeDto } from './rag.dto';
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
 * Orchestrates Module 4 & Phase 6C Autonomous Agentic Workflows:
 * multi-step query planning, parallel tool calling, Corrective RAG grading,
 * opt-in durable LangGraph PostgresSaver checkpointing, and HITL tool approvals.
 */
@Injectable()
export class AgentWorkflowService implements OnModuleDestroy {
  private readonly logger = new Logger(AgentWorkflowService.name);
  private pgPool: Pool | null = null;
  private checkpointerPromise: Promise<BaseCheckpointSaver> | null = null;
  private readonly memoryFallback = new MemorySaver();

  constructor(
    private readonly prisma: PrismaService,
    private readonly ragService: RagService,
    private readonly conversations: ConversationService,
    @Optional() private readonly mcpClient?: McpClientService,
  ) {}

  async onModuleDestroy(): Promise<void> {
    if (this.pgPool) {
      await this.pgPool.end().catch(() => undefined);
      this.pgPool = null;
    }
  }

  private async getCheckpointer(): Promise<BaseCheckpointSaver> {
    if (this.checkpointerPromise) return this.checkpointerPromise;

    this.checkpointerPromise = (async () => {
      const connStr = process.env.DATABASE_URL;
      if (!connStr) {
        this.logger.warn('DATABASE_URL unset; using in-memory LangGraph checkpointer.');
        return this.memoryFallback;
      }
      try {
        const pool = new Pool({ connectionString: connStr });
        this.pgPool = pool;
        const saver = new PostgresSaver(pool, undefined, { schema: 'langgraph' });
        await saver.setup();
        this.logger.log('LangGraph PostgresSaver initialized (schema: "langgraph").');
        return saver;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`PostgresSaver init failed (${msg}); falling back to MemorySaver.`);
        return this.memoryFallback;
      }
    })();

    return this.checkpointerPromise;
  }

  private async buildTools(dto: {
    knowledgeBaseId: string;
    documentIds?: string[];
    enableHybrid?: boolean;
    enableReranking?: boolean;
    topK?: number;
    minScore?: number;
  }, organizationId?: string, callerRole?: string) {
    const baseTools = createKnowledgeAgentTools({
      knowledgeBaseId: dto.knowledgeBaseId,
      organizationId,
      callerRole,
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
    callerRole?: string,
  ): Promise<RagQueryResponseDTO> {
    const startTime = Date.now();
    const kb = await this.ragService.verifyKnowledgeBaseAccess(dto.knowledgeBaseId, organizationId);
    const temperature = kb?.defaultTemperature ?? 0.2;
    const provider = await this.ragService.resolveWorkspaceLLMProvider(dto.llmConfig, organizationId);

    const { conversationId, history } = await this.conversations.resolveOrCreate({
      conversationId: dto.conversationId,
      persistConversation: dto.persistConversation,
      knowledgeBaseId: dto.knowledgeBaseId,
      organizationId,
      userId,
      initialQuery: dto.query,
      inlineHistory: dto.history,
    });

    const tools = await this.buildTools(dto, organizationId, callerRole);
    const modelUsed = `${provider.providerName}/${provider.modelName}`;

    let workflow: AgentWorkflowResult;
    if (dto.durable) {
      const checkpointer = await this.getCheckpointer();
      const lgRunner = new LangGraphWorkflowRunner(provider);
      const threadId = conversationId || `lg_${randomUUID()}`;
      const outcome = await lgRunner.runOrInterrupt(
        {
          query: dto.query,
          history,
          tools,
          systemPrompt: kb?.systemPrompt ?? undefined,
          maxSteps: dto.maxAgentSteps ?? 3,
          topK: dto.topK ?? 5,
        },
        { threadId, checkpointer },
      );

      if (outcome.interrupted) {
        return {
          answer: `Awaiting approval to run external tool "${outcome.approval.toolName}". Use /api/v1/rag/query/resume with threadId "${outcome.threadId}".`,
          citations: [],
          latencyMs: Date.now() - startTime,
          executionMode: 'agent',
          modelUsed,
          conversationId,
          agentSteps: outcome.steps,
          knowledgeBaseId: dto.knowledgeBaseId,
        };
      }
      workflow = outcome.workflow;
    } else {
      const runner = new AgentWorkflowRunner(provider);
      workflow = await runner.run({
        query: dto.query,
        history,
        tools,
        systemPrompt: kb?.systemPrompt ?? undefined,
        maxSteps: dto.maxAgentSteps ?? 3,
        topK: dto.topK ?? 5,
      });
    }

    try {
      const completion = await provider.chatCompletion(workflow.synthesisMessages, {
        temperature,
        maxTokens: 1400,
      });

      const latencyMs = Date.now() - startTime;
      const grounded = evaluateGroundedResponse(completion.content, workflow.citations);
      if (grounded.orphanedCitationIds.length > 0) {
        this.logger.warn(
          `Stripped orphaned citations [${grounded.orphanedCitationIds.join(', ')}] in agent run`,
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

      await this.conversations.appendTurn({
        conversationId,
        userQuery: dto.query,
        assistantAnswer: verifiedAnswer,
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
        answer: verifiedAnswer,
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

  private async *synthesizeAndStreamWorkflow(params: {
    workflow: AgentWorkflowResult;
    provider: ILLMProvider;
    modelUsed: string;
    temperature: number;
    query: string;
    conversationId?: string;
    startTime: number;
  }): AsyncIterable<RagStreamEvent> {
    const { workflow, provider, modelUsed, temperature, query, conversationId, startTime } = params;
    yield { type: 'citations', citations: workflow.citations };

    let fullAnswer = '';
    let reportedUsage: TokenUsage | undefined;
    try {
      for await (const token of provider.streamChatCompletion(workflow.synthesisMessages, {
        temperature,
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
    const grounded = evaluateGroundedResponse(fullAnswer, workflow.citations);
    if (grounded.orphanedCitationIds.length > 0) {
      this.logger.warn(
        `Stripped orphaned citations [${grounded.orphanedCitationIds.join(', ')}] in streamed agent run`,
      );
    }
    const verifiedAnswer = grounded.cleanedAnswer;
    const groundednessScore = grounded.groundednessScore;
    const tokensUsed: TokenUsageDTO = this.ragService.resolveStreamingUsage(
      workflow.synthesisMessages,
      verifiedAnswer,
      modelUsed,
      reportedUsage,
    );
    const estimatedCostUsd = tokensUsed.estimatedCostUsd ?? 0;

    await this.conversations.appendTurn({
      conversationId,
      userQuery: query,
      assistantAnswer: verifiedAnswer,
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

  async *streamQuery(
    dto: RagQueryDto,
    organizationId?: string,
    userId?: string,
    callerRole?: string,
  ): AsyncIterable<RagStreamEvent> {
    const startTime = Date.now();
    let provider: ILLMProvider;
    let conversationId: string | undefined;
    let history: Awaited<ReturnType<ConversationService['resolveOrCreate']>>['history'];
    let kbSystemPrompt: string | undefined;
    let temperature = 0.2;

    try {
      const kb = await this.ragService.verifyKnowledgeBaseAccess(dto.knowledgeBaseId, organizationId);
      kbSystemPrompt = kb?.systemPrompt ?? undefined;
      temperature = kb?.defaultTemperature ?? 0.2;
      provider = await this.ragService.resolveWorkspaceLLMProvider(dto.llmConfig, organizationId);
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

    const tools = await this.buildTools(dto, organizationId, callerRole);
    const queue = new AsyncEventQueue<RagStreamEvent>();

    if (dto.durable) {
      const checkpointer = await this.getCheckpointer();
      const lgRunner = new LangGraphWorkflowRunner(provider);
      const threadId = conversationId || `lg_${randomUUID()}`;

      const lgPromise = lgRunner
        .runOrInterrupt(
          {
            query: dto.query,
            history,
            tools,
            systemPrompt: kbSystemPrompt,
            maxSteps: dto.maxAgentSteps ?? 3,
            topK: dto.topK ?? 5,
          },
          {
            threadId,
            checkpointer,
            callbacks: {
              onStep: (step: AgentStepDTO) => {
                queue.push({ type: 'agent_step', step });
              },
            },
          },
        )
        .finally(() => queue.close());

      for await (const event of queue) {
        yield event;
      }

      let outcome: LangGraphExecutionOutcome;
      try {
        outcome = await lgPromise;
      } catch (err) {
        yield {
          type: 'error',
          message: err instanceof Error ? err.message : 'LangGraph workflow failed',
        };
        return;
      }

      if (outcome.interrupted) {
        yield {
          type: 'approval_required',
          threadId: outcome.threadId,
          conversationId,
          stepId: outcome.approval.stepId,
          toolName: outcome.approval.toolName,
          toolArgs: outcome.approval.toolArgs,
          rationale: outcome.approval.rationale,
        };
        return;
      }

      yield* this.synthesizeAndStreamWorkflow({
        workflow: outcome.workflow,
        provider,
        modelUsed,
        temperature,
        query: dto.query,
        conversationId,
        startTime,
      });
      return;
    }

    const runner = new AgentWorkflowRunner(provider);
    const workflowPromise = runner
      .run({
        query: dto.query,
        history,
        tools,
        systemPrompt: kbSystemPrompt,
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

    let workflow: AgentWorkflowResult;
    try {
      workflow = await workflowPromise;
    } catch (agentErr) {
      const message = agentErr instanceof Error ? agentErr.message : 'Agent workflow failed';
      yield { type: 'error', message };
      return;
    }

    yield* this.synthesizeAndStreamWorkflow({
      workflow,
      provider,
      modelUsed,
      temperature,
      query: dto.query,
      conversationId,
      startTime,
    });
  }

  async *streamResume(
    dto: RagResumeDto,
    organizationId?: string,
    callerRole?: string,
  ): AsyncIterable<RagStreamEvent> {
    const startTime = Date.now();
    let provider: ILLMProvider;
    let temperature = 0.2;

    try {
      const kb = await this.ragService.verifyKnowledgeBaseAccess(dto.knowledgeBaseId, organizationId);
      temperature = kb?.defaultTemperature ?? 0.2;
      provider = await this.ragService.resolveWorkspaceLLMProvider(dto.llmConfig, organizationId);
    } catch (prepErr) {
      yield {
        type: 'error',
        message: prepErr instanceof Error ? prepErr.message : 'Invalid resume configuration',
      };
      return;
    }

    const modelUsed = `${provider.providerName}/${provider.modelName}`;
    const tools = await this.buildTools(
      { knowledgeBaseId: dto.knowledgeBaseId },
      organizationId,
      callerRole,
    );
    const checkpointer = await this.getCheckpointer();
    const lgRunner = new LangGraphWorkflowRunner(provider);
    const queue = new AsyncEventQueue<RagStreamEvent>();

    const resumePromise = lgRunner
      .resume(
        dto.threadId,
        { approved: dto.approved, editedArgs: dto.editedArgs },
        {
          tools,
          checkpointer,
          callbacks: {
            onStep: (step: AgentStepDTO) => {
              queue.push({ type: 'agent_step', step });
            },
          },
        },
      )
      .finally(() => queue.close());

    for await (const event of queue) {
      yield event;
    }

    let outcome: LangGraphExecutionOutcome;
    try {
      outcome = await resumePromise;
    } catch (err) {
      yield {
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed resuming agent run',
      };
      return;
    }

    if (outcome.interrupted) {
      yield {
        type: 'approval_required',
        threadId: outcome.threadId,
        conversationId: dto.conversationId,
        stepId: outcome.approval.stepId,
        toolName: outcome.approval.toolName,
        toolArgs: outcome.approval.toolArgs,
        rationale: outcome.approval.rationale,
      };
      return;
    }

    yield* this.synthesizeAndStreamWorkflow({
      workflow: outcome.workflow,
      provider,
      modelUsed,
      temperature,
      query: dto.query,
      conversationId: dto.conversationId,
      startTime,
    });
  }
}
