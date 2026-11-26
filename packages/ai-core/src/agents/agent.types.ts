import { z } from 'zod';
import {
  AgentStepDTO,
  ConversationHistoryTurn,
  RagCitationDTO,
} from '@knowly/shared';
import { RetrievedChunk } from '../rag/retrieval.js';
import { ChatMessage } from '../interfaces/llm.interface.js';

export interface AgentToolExecutionResult {
  summary: string;
  chunks?: RetrievedChunk[];
  data?: Record<string, unknown>;
}

export interface AgentToolDefinition {
  name: string;
  description: string;
  parametersDescription: string;
  parameterSchema: z.ZodType<Record<string, unknown>>;
  execute: (args: Record<string, unknown>) => Promise<AgentToolExecutionResult>;
}

export const agentToolCallSchema = z.object({
  toolName: z.string().min(1),
  args: z.record(z.unknown()).default({}),
  rationale: z.string().optional(),
});

export const agentPlanDecisionSchema = z.object({
  strategy: z.enum(['direct', 'multi_step']).default('direct'),
  thought: z.string().min(1),
  subQueries: z.array(z.string()).default([]),
  toolCalls: z.array(agentToolCallSchema).min(1).max(5),
});

export type AgentPlanDecision = z.infer<typeof agentPlanDecisionSchema>;

export const evidenceGradeDecisionSchema = z.object({
  sufficient: z.boolean(),
  confidence: z.number().min(0).max(1),
  reason: z.string().min(1),
  refinedQuery: z.string().optional(),
});

export type EvidenceGradeDecision = z.infer<typeof evidenceGradeDecisionSchema>;

export interface AgentToolObservation {
  toolName: string;
  args: Record<string, unknown>;
  summary: string;
}

export interface AgentExecutionCallbacks {
  onStep?: (step: AgentStepDTO) => void;
}

export interface AgentWorkflowInput {
  query: string;
  history: ConversationHistoryTurn[];
  tools: AgentToolDefinition[];
  maxSteps?: number;
  topK?: number;
  callbacks?: AgentExecutionCallbacks;
}

export interface AgentWorkflowResult {
  steps: AgentStepDTO[];
  citations: RagCitationDTO[];
  synthesisMessages: ChatMessage[];
  observations: AgentToolObservation[];
}

