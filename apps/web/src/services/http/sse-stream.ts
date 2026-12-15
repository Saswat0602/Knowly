import type {
  AgentStepDTO,
  DeepResearchReportDTO,
  RagCitationDTO,
  RagExecutionMode,
  RagStreamEvent,
  StageLatenciesDTO,
  TokenUsageDTO,
} from '@knowly/shared';
import { API_BASE_URL, getStoredAuthToken } from './axios-client';

export interface RagStreamCallbacks {
  onMeta?: (meta: {
    conversationId?: string;
    rewrittenQuery?: string;
    executionMode?: RagExecutionMode;
    modelUsed?: string;
  }) => void;
  onAgentStep?: (step: AgentStepDTO) => void;
  onResearchReport?: (report: DeepResearchReportDTO) => void;
  onApprovalRequired?: (approval: {
    threadId: string;
    approvalId?: string;
    conversationId?: string;
    stepId: string;
    toolName: string;
    toolArgs: Record<string, unknown>;
    rationale?: string;
  }) => void;
  onToken: (token: string) => void;
  onCitations: (citations: RagCitationDTO[]) => void;
  onDone: (
    latencyMs: number,
    meta?: {
      conversationId?: string;
      groundednessScore?: number;
      executionMode?: RagExecutionMode;
      modelUsed?: string;
      tokensUsed?: TokenUsageDTO;
      estimatedCostUsd?: number;
      stageLatencies?: StageLatenciesDTO;
      cacheHit?: 'exact' | 'semantic';
      researchReport?: DeepResearchReportDTO;
    },
  ) => void;
  onError: (err: string) => void;
}

/** Reads Server-Sent Events emitted by Knowly RAG and Widget streaming endpoints. */
export async function postSseStream(
  path: string,
  payload: unknown,
  callbacks: RagStreamCallbacks,
  options?: { includeAuth?: boolean },
): Promise<void> {
  const token = options?.includeAuth !== false ? getStoredAuthToken() : null;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
  } catch (err) {
    callbacks.onError(err instanceof Error ? err.message : 'Streaming connection failed');
    return;
  }

  if (!res.ok || !res.body) {
    callbacks.onError(`RAG service responded with status ${res.status}`);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dispatchEvent = (evt: RagStreamEvent) => {
    if (evt.type === 'meta') callbacks.onMeta?.(evt);
    else if (evt.type === 'agent_step') callbacks.onAgentStep?.(evt.step);
    else if (evt.type === 'research_report') callbacks.onResearchReport?.(evt.report);
    else if (evt.type === 'approval_required') callbacks.onApprovalRequired?.(evt);
    else if (evt.type === 'token') callbacks.onToken(evt.token);
    else if (evt.type === 'citations') callbacks.onCitations(evt.citations);
    else if (evt.type === 'done') callbacks.onDone(evt.latencyMs, evt);
    else if (evt.type === 'error') callbacks.onError(evt.message);
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr || jsonStr === '[DONE]') continue;
      try {
        dispatchEvent(JSON.parse(jsonStr) as RagStreamEvent);
      } catch {
        // Ignore malformed SSE chunks
      }
    }
  }
}

