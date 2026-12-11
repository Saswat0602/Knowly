import {
  AgentStepDTO,
  AgentStepStatus,
  AgentStepType,
  ConversationHistoryTurn,
} from '@knowly/shared';
import { ChatMessage, ILLMProvider } from '../interfaces/llm.interface.js';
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
  AgentPlanDecision,
  agentPlanDecisionSchema,
  AgentToolDefinition,
  AgentToolObservation,
  EvidenceGradeDecision,
  evidenceGradeDecisionSchema,
} from './agent.types.js';

export interface RecordedToolCall {
  toolName: string;
  args: Record<string, unknown>;
  rationale?: string;
}

export type StepEmitter = (
  existingId: string | undefined,
  type: AgentStepType,
  title: string,
  status: AgentStepStatus,
  extra?: Partial<AgentStepDTO>,
) => AgentStepDTO;

export function createStepEmitter(
  steps: AgentStepDTO[],
  onStep?: (step: AgentStepDTO) => void,
): StepEmitter {
  let stepSeq = steps.length;
  return (existingId, type, title, status, extra) => {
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
    onStep?.(step);
    return step;
  };
}

export function buildFallbackPlan(query: string): AgentPlanDecision {
  const toolCalls: RecordedToolCall[] = [];
  const subQueries = query
    .split(/\b(?:and also|and compare|compared to|versus|vs\.?)\b/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6)
    .slice(0, 3);

  if (/\b(list|what documents|which files|inventory|catalog)\b/i.test(query)) {
    toolCalls.push({ toolName: 'list_knowledge_documents', args: {} });
  }

  const mathMatch = query.match(
    /(\d+(?:\.\d+)?\s*[+\-*/%^]\s*\d+(?:\.\d+)?(?:\s*[+\-*/%^]\s*\d+(?:\.\d+)?)*)/,
  );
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

export async function planQueryWithProvider(
  provider: ILLMProvider,
  query: string,
  history: ConversationHistoryTurn[],
  tools: AgentToolDefinition[],
): Promise<AgentPlanDecision> {
  try {
    const response = await provider.chatCompletion(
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

  return buildFallbackPlan(query);
}

export async function gradeEvidenceWithProvider(
  provider: ILLMProvider,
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
    const response = await provider.chatCompletion(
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
    chunks.slice(0, 3).reduce((acc, c) => acc + c.score, 0) /
    Math.max(1, Math.min(3, chunks.length));

  return {
    sufficient: chunks.length > 0 && avgTopScore >= 0.3,
    confidence: Number(avgTopScore.toFixed(2)),
    reason: `Heuristic check: ${chunks.length} chunk(s), average top relevance ${avgTopScore.toFixed(2)}.`,
  };
}

export function mergeRetrievedChunks(
  chunkMap: Map<string, RetrievedChunk>,
  incoming?: RetrievedChunk[],
): void {
  if (!incoming) return;
  for (const chunk of incoming) {
    const key = `${chunk.documentId}:${chunk.metadata.chunkIndex}`;
    const existing = chunkMap.get(key);
    if (!existing || chunk.score > existing.score) {
      chunkMap.set(key, chunk);
    }
  }
}

export function sortAndRankChunks(
  chunks: Iterable<RetrievedChunk>,
  limit: number,
): RetrievedChunk[] {
  return Array.from(chunks)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export async function executeSingleToolCall(
  call: RecordedToolCall,
  toolMap: Map<string, AgentToolDefinition>,
  chunkMap: Map<string, RetrievedChunk>,
  observations: AgentToolObservation[],
  emitStep: StepEmitter,
  existingPendingStepId?: string,
): Promise<void> {
  const tool = toolMap.get(call.toolName);
  const start = Date.now();
  const pending = emitStep(existingPendingStepId, 'tool_call', `Running ${call.toolName}`, 'running', {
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

    mergeRetrievedChunks(chunkMap, output.chunks);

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
}

export function buildSynthesisPromptMessages(
  query: string,
  history: ConversationHistoryTurn[],
  contextText: string,
  observations: AgentToolObservation[],
  customSystemPrompt?: string,
): ChatMessage[] {
  const systemPrompt = customSystemPrompt?.trim()
    ? `KNOWLEDGE BASE PERSONA:\n${customSystemPrompt.trim()}\n\n${AGENT_SYNTHESIS_SYSTEM_PROMPT}`
    : AGENT_SYNTHESIS_SYSTEM_PROMPT;

  return [
    { role: 'system', content: systemPrompt },
    ...history.slice(-4).map((h) => ({ role: h.role, content: h.content })),
    { role: 'user', content: formatSynthesisPrompt(query, contextText, observations) },
  ];
}

