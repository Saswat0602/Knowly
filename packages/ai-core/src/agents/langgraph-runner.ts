import {
  Annotation,
  BaseCheckpointSaver,
  Command,
  END,
  interrupt,
  isInterrupted,
  MemorySaver,
  START,
  StateGraph,
} from '@langchain/langgraph';
export { BaseCheckpointSaver, MemorySaver } from '@langchain/langgraph';
import {
  AgentStepDTO,
  ConversationHistoryTurn,
  RagCitationDTO,
} from '@knowly/shared';
import { ChatMessage, ILLMProvider } from '../interfaces/llm.interface.js';
import { wrapUntrustedToolData } from '../rag/citation-verifier.js';
import { ContextBuilder } from '../rag/context.js';
import { RetrievedChunk } from '../rag/retrieval.js';
import {
  buildSynthesisPromptMessages,
  createStepEmitter,
  executeSingleToolCall,
  gradeEvidenceWithProvider,
  mergeRetrievedChunks,
  planQueryWithProvider,
  RecordedToolCall,
  sortAndRankChunks,
} from './agent-helpers.js';
import {
  AgentExecutionCallbacks,
  AgentToolDefinition,
  AgentToolObservation,
  AgentWorkflowInput,
  EvidenceGradeDecision,
  LangGraphExecutionOutcome,
  PendingToolApproval,
  ToolApprovalResumeDecision,
  ToolIdempotencyGuard,
} from './agent.types.js';

const AgentGraphState = Annotation.Root({
  query: Annotation<string>,
  history: Annotation<ConversationHistoryTurn[]>,
  systemPrompt: Annotation<string | undefined>,
  maxSteps: Annotation<number>,
  topK: Annotation<number>,
  iteration: Annotation<number>,
  pendingToolCalls: Annotation<RecordedToolCall[]>,
  executedQueries: Annotation<string[]>,
  steps: Annotation<AgentStepDTO[]>,
  observations: Annotation<AgentToolObservation[]>,
  chunks: Annotation<RetrievedChunk[]>,
  lastGrade: Annotation<EvidenceGradeDecision | null>,
  citations: Annotation<RagCitationDTO[]>,
  synthesisMessages: Annotation<ChatMessage[]>,
});

type GraphStateType = typeof AgentGraphState.State;

export interface LangGraphRunOptions {
  threadId: string;
  checkpointer?: BaseCheckpointSaver;
  callbacks?: AgentExecutionCallbacks;
  idempotencyGuard?: ToolIdempotencyGuard;
}

/**
 * Durable LangGraph CRAG StateGraph supporting PostgreSQL checkpoint persistence
 * and Human-in-the-Loop (`interrupt`) tool approvals on sensitive MCP calls.
 */
export class LangGraphWorkflowRunner {
  private readonly contextBuilder = new ContextBuilder();

  constructor(private readonly provider: ILLMProvider) {}

  private buildCompiledGraph(
    tools: AgentToolDefinition[],
    checkpointer: BaseCheckpointSaver,
    callbacks?: AgentExecutionCallbacks,
    idempotencyContext?: { threadId: string; guard: ToolIdempotencyGuard },
  ) {
    const toolMap = new Map(tools.map((t) => [t.name, t]));

    const graph = new StateGraph(AgentGraphState)
      .addNode('plan', async (state: GraphStateType) => {
        const steps = [...(state.steps ?? [])];
        const emitStep = createStepEmitter(steps, callbacks?.onStep);

        const planStart = Date.now();
        const planStep = emitStep(undefined, 'plan', 'Planning research strategy', 'running');
        const plan = await planQueryWithProvider(
          this.provider,
          state.query,
          state.history ?? [],
          tools,
        );
        emitStep(planStep.id, 'plan', 'Research plan ready', 'completed', {
          stepNumber: planStep.stepNumber,
          detail: plan.thought,
          durationMs: Date.now() - planStart,
        });

        if (plan.subQueries.length > 1) {
          emitStep(
            undefined,
            'decompose',
            `Decomposed into ${plan.subQueries.length} sub-queries`,
            'completed',
            { detail: plan.subQueries.join(' • ') },
          );
        }

        const initialExecuted = plan.toolCalls
          .filter((c) => c.toolName === 'search_knowledge_base')
          .map((c) => String(c.args.query ?? '').toLowerCase());

        return {
          steps,
          pendingToolCalls: plan.toolCalls,
          executedQueries: initialExecuted,
        };
      })
      .addNode('tools', async (state: GraphStateType) => {
        const steps = [...(state.steps ?? [])];
        const emitStep = createStepEmitter(steps, callbacks?.onStep);
        const observations = [...(state.observations ?? [])];
        const chunkMap = new Map<string, RetrievedChunk>();
        mergeRetrievedChunks(chunkMap, state.chunks ?? []);

        const batch = state.pendingToolCalls ?? [];
        const immediateCalls = batch.filter((c) => !toolMap.get(c.toolName)?.requiresApproval);
        const gatedCalls = batch.filter((c) => toolMap.get(c.toolName)?.requiresApproval);

        if (immediateCalls.length > 0) {
          await Promise.all(
            immediateCalls.map((call) =>
              executeSingleToolCall(call, toolMap, chunkMap, observations, emitStep),
            ),
          );
        }

        for (const call of gatedCalls) {
          const approvalStep = emitStep(
            undefined,
            'tool_call',
            `Awaiting approval for ${call.toolName}`,
            'running',
            {
              toolName: call.toolName,
              toolArgs: call.args,
              detail: call.rationale ?? 'External tool requires human confirmation before executing.',
            },
          );

          const decision = interrupt<PendingToolApproval, ToolApprovalResumeDecision>({
            stepId: approvalStep.id,
            toolName: call.toolName,
            toolArgs: call.args,
            rationale: call.rationale,
          });

          if (!decision?.approved) {
            const feedbackText = decision?.userFeedback?.trim()
              ? ` Feedback: ${decision.userFeedback.trim()}`
              : '';
            observations.push({
              toolName: call.toolName,
              args: call.args,
              summary: wrapUntrustedToolData(
                `hitl:${call.toolName}:REJECTED_BY_USER`,
                `Tool execution denied by user.${feedbackText}`,
              ),
            });
            emitStep(approvalStep.id, 'tool_call', `Denied ${call.toolName}`, 'failed', {
              stepNumber: approvalStep.stepNumber,
              toolName: call.toolName,
              toolArgs: call.args,
              resultSummary: decision?.userFeedback?.trim()
                ? `Skipped at user request: ${decision.userFeedback.trim()}`
                : 'Skipped at user request.',
            });
            continue;
          }

          const effectiveCall: RecordedToolCall = {
            ...call,
            args: decision.editedArgs ?? call.args,
          };
          await executeSingleToolCall(
            effectiveCall,
            toolMap,
            chunkMap,
            observations,
            emitStep,
            approvalStep.id,
            idempotencyContext,
          );
        }

        return {
          steps,
          observations,
          chunks: Array.from(chunkMap.values()),
          pendingToolCalls: [],
        };
      })
      .addNode('grade', async (state: GraphStateType) => {
        const steps = [...(state.steps ?? [])];
        const emitStep = createStepEmitter(steps, callbacks?.onStep);
        const nextIteration = (state.iteration ?? 0) + 1;

        if (nextIteration >= (state.maxSteps ?? 3)) {
          return { steps, iteration: nextIteration, lastGrade: null };
        }

        const gradeStart = Date.now();
        const gradeStep = emitStep(
          undefined,
          'evaluate',
          'Evaluating evidence sufficiency',
          'running',
        );
        const topChunks = sortAndRankChunks(state.chunks ?? [], (state.topK ?? 6) * 2);
        const grade = await gradeEvidenceWithProvider(
          this.provider,
          state.query,
          topChunks,
          state.observations ?? [],
        );

        emitStep(
          gradeStep.id,
          'evaluate',
          grade.sufficient
            ? `Evidence verified (${Math.round(grade.confidence * 100)}% confidence)`
            : 'Evidence incomplete — refining search',
          'completed',
          {
            stepNumber: gradeStep.stepNumber,
            detail: grade.reason,
            durationMs: Date.now() - gradeStart,
          },
        );

        return {
          steps,
          iteration: nextIteration,
          lastGrade: grade,
        };
      })
      .addNode('reformulate', async (state: GraphStateType) => {
        const steps = [...(state.steps ?? [])];
        const emitStep = createStepEmitter(steps, callbacks?.onStep);
        const refined = state.lastGrade?.refinedQuery?.trim() || state.query;

        emitStep(undefined, 'reformulate', 'Reformulating retrieval query', 'completed', {
          detail: refined,
        });

        return {
          steps,
          executedQueries: [...(state.executedQueries ?? []), refined.toLowerCase()],
          pendingToolCalls: [
            { toolName: 'search_knowledge_base', args: { query: refined, topK: state.topK ?? 6 } },
          ],
        };
      })
      .addNode('synthesize', async (state: GraphStateType) => {
        const steps = [...(state.steps ?? [])];
        const emitStep = createStepEmitter(steps, callbacks?.onStep);
        const uniqueChunks = sortAndRankChunks(state.chunks ?? [], Math.max(state.topK ?? 6, 8));
        const observations = state.observations ?? [];

        emitStep(undefined, 'synthesize', 'Synthesizing grounded response', 'completed', {
          detail: `Using ${(state.chunks ?? []).length} unique chunk(s) and ${observations.length} tool observation(s)`,
        });

        const { contextText, citations } = this.contextBuilder.build(uniqueChunks, 3600);
        const synthesisMessages = buildSynthesisPromptMessages(
          state.query,
          state.history ?? [],
          contextText,
          observations,
          state.systemPrompt,
        );

        return {
          steps,
          citations: citations as RagCitationDTO[],
          synthesisMessages,
        };
      })
      .addEdge(START, 'plan')
      .addEdge('plan', 'tools')
      .addEdge('tools', 'grade')
      .addConditionalEdges('grade', (state: GraphStateType) => {
        const grade = state.lastGrade;
        const refined = grade?.refinedQuery?.trim();
        const alreadyRan = refined
          ? (state.executedQueries ?? []).includes(refined.toLowerCase())
          : true;

        if (
          (state.iteration ?? 0) >= (state.maxSteps ?? 3) ||
          !grade ||
          grade.sufficient ||
          !refined ||
          alreadyRan
        ) {
          return 'synthesize';
        }
        return 'reformulate';
      })
      .addEdge('reformulate', 'tools')
      .addEdge('synthesize', END);

    return graph.compile({ checkpointer });
  }

  private interpretOutcome(
    rawResult: GraphStateType & { __interrupt__?: Array<{ value?: unknown }> },
    threadId: string,
  ): LangGraphExecutionOutcome {
    if (isInterrupted(rawResult)) {
      const firstInterrupt = rawResult.__interrupt__?.[0]?.value as PendingToolApproval | undefined;
      if (firstInterrupt) {
        return {
          interrupted: true,
          threadId,
          approval: firstInterrupt,
          steps: rawResult.steps ?? [],
        };
      }
    }

    return {
      interrupted: false,
      workflow: {
        steps: rawResult.steps ?? [],
        citations: rawResult.citations ?? [],
        synthesisMessages: rawResult.synthesisMessages ?? [],
        observations: rawResult.observations ?? [],
      },
    };
  }

  async runOrInterrupt(
    input: AgentWorkflowInput,
    options: LangGraphRunOptions,
  ): Promise<LangGraphExecutionOutcome> {
    const checkpointer = options.checkpointer ?? new MemorySaver();
    const compiled = this.buildCompiledGraph(
      input.tools,
      checkpointer,
      options.callbacks ?? input.callbacks,
      options.idempotencyGuard
        ? { threadId: options.threadId, guard: options.idempotencyGuard }
        : undefined,
    );

    const maxSteps = Math.min(Math.max(input.maxSteps ?? 3, 1), 6);
    const result = (await compiled.invoke(
      {
        query: input.query,
        history: input.history,
        systemPrompt: input.systemPrompt,
        maxSteps,
        topK: input.topK ?? 6,
        iteration: 0,
        pendingToolCalls: [],
        executedQueries: [],
        steps: [],
        observations: [],
        chunks: [],
        lastGrade: null,
        citations: [],
        synthesisMessages: [],
      },
      { configurable: { thread_id: options.threadId } },
    )) as GraphStateType & { __interrupt__?: Array<{ value?: unknown }> };

    return this.interpretOutcome(result, options.threadId);
  }

  async resume(
    threadId: string,
    decision: ToolApprovalResumeDecision,
    context: {
      tools: AgentToolDefinition[];
      checkpointer: BaseCheckpointSaver;
      callbacks?: AgentExecutionCallbacks;
      idempotencyGuard?: ToolIdempotencyGuard;
    },
  ): Promise<LangGraphExecutionOutcome> {
    const compiled = this.buildCompiledGraph(
      context.tools,
      context.checkpointer,
      context.callbacks,
      context.idempotencyGuard
        ? { threadId, guard: context.idempotencyGuard }
        : undefined,
    );
    const result = (await compiled.invoke(new Command({ resume: decision }), {
      configurable: { thread_id: threadId },
    })) as GraphStateType & { __interrupt__?: Array<{ value?: unknown }> };

    return this.interpretOutcome(result, threadId);
  }
}
