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
  sensitivity?: 'safe' | 'sensitive';
  requiresApproval?: boolean;
  execute: (args: Record<string, unknown>) => Promise<AgentToolExecutionResult>;
}

export interface PendingToolApproval {
  stepId: string;
  toolName: string;
  toolArgs: Record<string, unknown>;
  rationale?: string;
}

export interface ToolApprovalResumeDecision {
  approved: boolean;
  editedArgs?: Record<string, unknown>;
  userFeedback?: string;
}

export interface ToolIdempotencyCheckResult {
  skip: boolean;
  cachedSummary?: string;
}

export interface ToolIdempotencyGuard {
  checkOrReserve(params: {
    threadId: string;
    stepId: string;
    toolName: string;
    args: Record<string, unknown>;
    argumentsHash: string;
  }): Promise<ToolIdempotencyCheckResult>;
  recordOutcome(params: {
    threadId: string;
    stepId: string;
    toolName: string;
    argumentsHash: string;
    status: 'COMPLETED' | 'FAILED';
    resultSummary: string;
    resultJson?: Record<string, unknown>;
  }): Promise<void>;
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
  systemPrompt?: string;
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

export type LangGraphExecutionOutcome =
  | {
      interrupted: true;
      threadId: string;
      approval: PendingToolApproval;
      steps: AgentStepDTO[];
    }
  | {
      interrupted: false;
      workflow: AgentWorkflowResult;
    };

