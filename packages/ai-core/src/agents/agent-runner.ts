import {
  AgentStepDTO,
  AgentStepStatus,
  AgentStepType,
  RagCitationDTO,
} from '@knowly/shared';
import { ChatMessage, ILLMProvider } from '../interfaces/llm.interface.js';
import { ContextBuilder } from '../rag/context.js';
import { RetrievedChunk } from '../rag/retrieval.js';
import {
  AGENT_PLANNER_SYSTEM_PROMPT,
  AGENT_SYNTHESIS_SYSTEM_PROMPT,
  CRAG_GRADER_SYSTEM_PROMPT,
  formatGraderPrompt,
  formatPlannerPrompt,
  formatSynthesisPrompt,
  parseJsonObjectFromModelOutput,
} from './agent-prompts.js';
import {
  AgentExecutionCallbacks,
  AgentPlanDecision,
  agentPlanDecisionSchema,
  AgentToolDefinition,
  AgentToolObservation,
  AgentWorkflowInput,
  AgentWorkflowResult,
  EvidenceGradeDecision,
  evidenceGradeDecisionSchema,
} from './agent.types.js';

interface RecordedToolCall {
  toolName: string;
  args: Record<string, unknown>;
  rationale?: string;
}

/**
 * Bounded TypeScript Agent State Machine implementing:
 * Plan & Decompose -> Parallel Tool Execution -> Corrective RAG Grading -> Reformulation Loop -> Grounded Synthesis.
 */
export class AgentWorkflowRunner {
  private readonly contextBuilder = new ContextBuilder();

  constructor(private readonly provider: ILLMProvider) {}

  async run(input: AgentWorkflowInput): Promise<AgentWorkflowResult> {
    const maxIterations = Math.min(Math.max(input.maxSteps ?? 3, 1), 6);
    const topK = input.topK ?? 6;
    const steps: AgentStepDTO[] = [];
    const observations: AgentToolObservation[] = [];
    const chunkMap = new Map<string, RetrievedChunk>();
    const toolMap = new Map(input.tools.map((t) => [t.name, t]));
    let stepSeq = 0;

    const emitStep = (
      existingId: string | undefined,
      type: AgentStepType,
      title: string,
      status: AgentStepStatus,
      extra?: Partial<AgentStepDTO>,
    ): AgentStepDTO => {
      const id = existingId ?? `step-${++stepSeq}`;
      const step: AgentStepDTO = {
        id,
        stepNumber: extra?.stepNumber ?? stepSeq,
        type,
        title,
        status,
        timestamp: new Date().toISOString(),
        ...extra,
      };
      const idx = steps.findIndex((s) => s.id === id);
      if (idx >= 0) steps[idx] = step;
      else steps.push(step);
      input.callbacks?.onStep?.(step);
      return step;
    };

    // 1. Plan & Decompose
    const planStart = Date.now();
    const planStep = emitStep(undefined, 'plan', 'Planning research strategy', 'running');
    const plan = await this.planQuery(input.query, input.history, input.tools);
    emitStep(planStep.id, 'plan', 'Research plan ready', 'completed', {
      stepNumber: planStep.stepNumber,
      detail: plan.thought,
      durationMs: Date.now() - planStart,
    });

    if (plan.subQueries.length > 1) {
      emitStep(undefined, 'decompose', `Decomposed into ${plan.subQueries.length} sub-queries`, 'completed', {
        detail: plan.subQueries.join(' • '),
      });
    }

    // 2. Execute Initial Tool Calls
    await this.executeToolBatch(
      plan.toolCalls,
      toolMap,
      chunkMap,
      observations,
      emitStep,
    );

    // 3. Corrective RAG Grading & Reformulation Loop
    const executedQueries = new Set<string>(
      plan.toolCalls
        .filter((c) => c.toolName === 'search_knowledge_base')
        .map((c) => String(c.args.query ?? '').toLowerCase()),
    );

    for (let iter = 1; iter < maxIterations; iter++) {
      const gradeStart = Date.now();
      const gradeStep = emitStep(undefined, 'evaluate', 'Evaluating evidence sufficiency', 'running');
      const currentChunks = this.sortAndRankChunks(chunkMap, topK * 2);
      const grade = await this.gradeEvidence(input.query, currentChunks, observations);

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

      if (grade.sufficient || !grade.refinedQuery?.trim()) {
        break;
      }

      const refined = grade.refinedQuery.trim();
      if (executedQueries.has(refined.toLowerCase())) {
        break;
      }
      executedQueries.add(refined.toLowerCase());

      emitStep(undefined, 'reformulate', 'Reformulating retrieval query', 'completed', {
        detail: refined,
      });

      await this.executeToolBatch(
        [{ toolName: 'search_knowledge_base', args: { query: refined, topK } }],
        toolMap,
        chunkMap,
        observations,
        emitStep,
      );
    }

    // 4. Build Deduplicated Context & Final Synthesis Prompt
    emitStep(undefined, 'synthesize', 'Synthesizing grounded response', 'completed', {
      detail: `Using ${chunkMap.size} unique chunk(s) and ${observations.length} tool observation(s)`,
    });

    const finalChunks = this.sortAndRankChunks(chunkMap, Math.max(topK, 8));
    const { contextText, citations } = this.contextBuilder.build(finalChunks, 3600);
    const synthesisMessages: ChatMessage[] = [
      { role: 'system', content: AGENT_SYNTHESIS_SYSTEM_PROMPT },
      ...input.history.slice(-4).map((h) => ({ role: h.role, content: h.content })),
      { role: 'user', content: formatSynthesisPrompt(input.query, contextText, observations) },
    ];

    return {
      steps,
      citations: citations as RagCitationDTO[],
      synthesisMessages,
      observations,
    };
  }

  private async planQuery(
    query: string,
    history: AgentWorkflowInput['history'],
    tools: AgentToolDefinition[],
  ): Promise<AgentPlanDecision> {
    try {
      const response = await this.provider.chatCompletion(
        [
          { role: 'system', content: AGENT_PLANNER_SYSTEM_PROMPT },
          { role: 'user', content: formatPlannerPrompt(query, history, tools) },
        ],
        { temperature: 0.1, maxTokens: 450, responseFormat: 'json_object' },
      );

      const parsedJson = parseJsonObjectFromModelOutput(response.content);
      if (parsedJson) {
        const result = agentPlanDecisionSchema.safeParse(parsedJson);
        if (result.success) {
          return result.data;
        }
      }
    } catch {
      // Fall through to deterministic heuristic planner
    }

    return this.buildFallbackPlan(query);
  }

  private buildFallbackPlan(query: string): AgentPlanDecision {
    const toolCalls: RecordedToolCall[] = [];
    const subQueries = query
      .split(/\b(?:and also|and compare|compared to|versus|vs\.?)\b/i)
      .map((s) => s.trim())
      .filter((s) => s.length >= 6)
      .slice(0, 3);

    if (/\b(list|what documents|which files|inventory|catalog)\b/i.test(query)) {
      toolCalls.push({ toolName: 'list_knowledge_documents', args: {} });
    }

    const mathMatch = query.match(/(\d+(?:\.\d+)?\s*[+\-*/%^]\s*\d+(?:\.\d+)?(?:\s*[+\-*/%^]\s*\d+(?:\.\d+)?)*)/);
    if (mathMatch?.[1]) {
      toolCalls.push({
        toolName: 'calculate_expression',
        args: { expression: mathMatch[1] },
      });
    }

    if (subQueries.length > 1) {
      for (const sq of subQueries) {
        toolCalls.push({ toolName: 'search_knowledge_base', args: { query: sq } });
      }
      return {
        strategy: 'multi_step',
        thought: `Decomposed question into ${subQueries.length} focused searches.`,
        subQueries,
        toolCalls,
      };
    }

    toolCalls.push({ toolName: 'search_knowledge_base', args: { query } });
    return {
      strategy: toolCalls.length > 1 ? 'multi_step' : 'direct',
      thought: 'Searching knowledge base with primary query.',
      subQueries: [],
      toolCalls,
    };
  }

  private async executeToolBatch(
    toolCalls: RecordedToolCall[],
    toolMap: Map<string, AgentToolDefinition>,
    chunkMap: Map<string, RetrievedChunk>,
    observations: AgentToolObservation[],
    emitStep: (
      existingId: string | undefined,
      type: AgentStepType,
      title: string,
      status: AgentStepStatus,
      extra?: Partial<AgentStepDTO>,
    ) => AgentStepDTO,
  ): Promise<void> {
    await Promise.all(
      toolCalls.map(async (call) => {
        const tool = toolMap.get(call.toolName);
        const start = Date.now();
        const stepTitle = `Running ${call.toolName}`;
        const pending = emitStep(undefined, 'tool_call', stepTitle, 'running', {
          toolName: call.toolName,
          toolArgs: call.args,
          detail: call.rationale,
        });

        if (!tool) {
          emitStep(pending.id, 'tool_call', `Unknown tool: ${call.toolName}`, 'failed', {
            stepNumber: pending.stepNumber,
            toolName: call.toolName,
            toolArgs: call.args,
            resultSummary: `Tool "${call.toolName}" is not registered.`,
            durationMs: Date.now() - start,
          });
          return;
        }

        try {
          const parsedArgs = tool.parameterSchema.parse(call.args);
          const output = await tool.execute(parsedArgs);

          if (output.chunks) {
            for (const chunk of output.chunks) {
              const key = `${chunk.documentId}:${chunk.metadata.chunkIndex}`;
              const existing = chunkMap.get(key);
              if (!existing || chunk.score > existing.score) {
                chunkMap.set(key, chunk);
              }
            }
          }

          observations.push({
            toolName: call.toolName,
            args: parsedArgs,
            summary: output.summary,
          });

          emitStep(pending.id, 'tool_call', `Completed ${call.toolName}`, 'completed', {
            stepNumber: pending.stepNumber,
            toolName: call.toolName,
            toolArgs: parsedArgs,
            resultSummary: output.summary,
            durationMs: Date.now() - start,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          emitStep(pending.id, 'tool_call', `Tool failed: ${call.toolName}`, 'failed', {
            stepNumber: pending.stepNumber,
            toolName: call.toolName,
            toolArgs: call.args,
            resultSummary: msg,
            durationMs: Date.now() - start,
          });
        }
      }),
    );
  }

  private async gradeEvidence(
    query: string,
    chunks: RetrievedChunk[],
    observations: AgentToolObservation[],
  ): Promise<EvidenceGradeDecision> {
    if (chunks.length === 0 && observations.every((o) => o.toolName === 'search_knowledge_base')) {
      return {
        sufficient: false,
        confidence: 0.1,
        reason: 'No chunks matched initial query.',
        refinedQuery: query
          .replace(/^(what|how|why|explain|describe|compare|tell me about)\s+/i, '')
          .trim(),
      };
    }

    try {
      const response = await this.provider.chatCompletion(
        [
          { role: 'system', content: CRAG_GRADER_SYSTEM_PROMPT },
          { role: 'user', content: formatGraderPrompt(query, chunks, observations) },
        ],
        { temperature: 0, maxTokens: 250, responseFormat: 'json_object' },
      );

      const parsedJson = parseJsonObjectFromModelOutput(response.content);
      if (parsedJson) {
        const result = evidenceGradeDecisionSchema.safeParse(parsedJson);
        if (result.success) {
          return result.data;
        }
      }
    } catch {
      // Fall back to score heuristic below
    }

    const avgTopScore =
      chunks.slice(0, 3).reduce((acc, c) => acc + c.score, 0) / Math.max(1, Math.min(3, chunks.length));

    return {
      sufficient: chunks.length > 0 && avgTopScore >= 0.3,
      confidence: Number(avgTopScore.toFixed(2)),
      reason: `Heuristic check: ${chunks.length} chunk(s), average top relevance ${avgTopScore.toFixed(2)}.`,
    };
  }

  private sortAndRankChunks(chunkMap: Map<string, RetrievedChunk>, limit: number): RetrievedChunk[] {
    return Array.from(chunkMap.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }
}

export type { AgentExecutionCallbacks };

