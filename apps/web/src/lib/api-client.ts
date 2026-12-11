import {
  HealthCheckResponse,
  KnowledgeBaseDTO,
  DocumentDTO,
  DocumentChunkDTO,
  RagQueryRequestDTO,
  RagQueryResponseDTO,
  RagCitationDTO,
  RagExecutionMode,
  RagStreamEvent,
  AgentStepDTO,
  ApiKeyDTO,
  AuthSessionDTO,
  ConnectorType,
  ConversationDTO,
  CreateApiKeyResponseDTO,
  DataConnectorDTO,
  EvaluationRunDTO,
  EvaluationTestCaseDTO,
  McpServerConnectionDTO,
  PublicWidgetInfoDTO,
  RagResumeRequestDTO,
  StageLatenciesDTO,
  TokenUsageDTO,
  UsageSummaryDTO,
  UsageTimeseriesDTO,
  UserLLMConfigDTO,
} from '@knowly/shared';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
const AUTH_TOKEN_KEY = 'knowly_auth_token';

export function getStoredAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function getAuthHeaders(): Record<string, string> {
  const token = getStoredAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function registerAccount(payload: {
  name: string;
  email: string;
  password: string;
  organizationName?: string;
}): Promise<{ data?: AuthSessionDTO; error?: string }> {
  try {
    const res = await fetch(`${API_BASE_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await res.json();
    if (!res.ok) {
      return { error: Array.isArray(body.message) ? body.message[0] : body.message || 'Registration failed' };
    }
    return { data: body as AuthSessionDTO };
  } catch {
    return { error: 'Network error contacting API' };
  }
}

export async function loginAccount(payload: {
  email: string;
  password: string;
}): Promise<{ data?: AuthSessionDTO; error?: string }> {
  try {
    const res = await fetch(`${API_BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await res.json();
    if (!res.ok) {
      return { error: Array.isArray(body.message) ? body.message[0] : body.message || 'Login failed' };
    }
    return { data: body as AuthSessionDTO };
  } catch {
    return { error: 'Network error contacting API' };
  }
}

export async function fetchCurrentProfile(): Promise<Omit<AuthSessionDTO, 'accessToken'> | null> {
  const token = getStoredAuthToken();
  if (!token) return null;
  try {
    const res = await fetch(`${API_BASE_URL}/auth/me`, {
      cache: 'no-store',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) return null;
    return (await res.json()) as Omit<AuthSessionDTO, 'accessToken'>;
  } catch {
    return null;
  }
}

export async function fetchApiHealth(): Promise<HealthCheckResponse | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/health`, {
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as HealthCheckResponse;
  } catch {
    return null;
  }
}

export async function fetchKnowledgeBases(): Promise<KnowledgeBaseDTO[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/knowledge-bases`, {
      cache: 'no-store',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) return [];
    return (await res.json()) as KnowledgeBaseDTO[];
  } catch {
    return [];
  }
}

export async function createKnowledgeBase(
  name: string,
  description?: string,
  systemPrompt?: string | null,
  defaultTemperature?: number | null,
): Promise<KnowledgeBaseDTO | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/knowledge-bases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        name,
        description,
        ...(systemPrompt !== undefined ? { systemPrompt } : {}),
        ...(defaultTemperature !== undefined ? { defaultTemperature } : {}),
      }),
    });
    if (!res.ok) return null;
    return (await res.json()) as KnowledgeBaseDTO;
  } catch {
    return null;
  }
}

export async function updateKnowledgeBase(
  id: string,
  name: string,
  description?: string,
  systemPrompt?: string | null,
  defaultTemperature?: number | null,
): Promise<KnowledgeBaseDTO | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/knowledge-bases/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        name,
        description,
        ...(systemPrompt !== undefined ? { systemPrompt } : {}),
        ...(defaultTemperature !== undefined ? { defaultTemperature } : {}),
      }),
    });
    if (!res.ok) return null;
    return (await res.json()) as KnowledgeBaseDTO;
  } catch {
    return null;
  }
}

export async function deleteKnowledgeBase(id: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE_URL}/knowledge-bases/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function generateKbShareToken(id: string): Promise<KnowledgeBaseDTO | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/knowledge-bases/${id}/share-token`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) return null;
    return (await res.json()) as KnowledgeBaseDTO;
  } catch {
    return null;
  }
}

export async function revokeKbShareToken(id: string): Promise<KnowledgeBaseDTO | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/knowledge-bases/${id}/share-token`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) return null;
    return (await res.json()) as KnowledgeBaseDTO;
  } catch {
    return null;
  }
}

export async function fetchPublicWidgetInfo(
  shareToken: string,
): Promise<PublicWidgetInfoDTO | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/widget/${encodeURIComponent(shareToken)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as PublicWidgetInfoDTO;
  } catch {
    return null;
  }
}

export async function fetchDocuments(kbId: string): Promise<DocumentDTO[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/documents/knowledge-base/${kbId}`, {
      cache: 'no-store',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) return [];
    return (await res.json()) as DocumentDTO[];
  } catch {
    return [];
  }
}

export async function uploadDocument(
  file: File,
  knowledgeBaseId: string,
  title?: string,
): Promise<DocumentDTO | null> {
  try {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('knowledgeBaseId', knowledgeBaseId);
    if (title) formData.append('title', title);

    const res = await fetch(`${API_BASE_URL}/documents/upload`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
      body: formData,
    });
    if (!res.ok) return null;
    return (await res.json()) as DocumentDTO;
  } catch {
    return null;
  }
}

export async function retryDocument(id: string): Promise<DocumentDTO | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/documents/${id}/retry`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) return null;
    return (await res.json()) as DocumentDTO;
  } catch {
    return null;
  }
}

export async function deleteDocument(id: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE_URL}/documents/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchDocumentChunks(documentId: string): Promise<DocumentChunkDTO[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/documents/${documentId}/chunks`, {
      cache: 'no-store',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) return [];
    return (await res.json()) as DocumentChunkDTO[];
  } catch {
    return [];
  }
}

export async function queryRag(req: RagQueryRequestDTO): Promise<RagQueryResponseDTO | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/rag/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(req),
    });
    if (!res.ok) return null;
    return (await res.json()) as RagQueryResponseDTO;
  } catch {
    return null;
  }
}

export async function fetchConversations(kbId: string): Promise<ConversationDTO[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/rag/conversations?knowledgeBaseId=${kbId}`, {
      cache: 'no-store',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) return [];
    return (await res.json()) as ConversationDTO[];
  } catch {
    return [];
  }
}

export async function fetchConversation(id: string): Promise<ConversationDTO | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/rag/conversations/${id}`, {
      cache: 'no-store',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) return null;
    return (await res.json()) as ConversationDTO;
  } catch {
    return null;
  }
}

export async function deleteConversation(id: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE_URL}/rag/conversations/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchUsageSummary(
  knowledgeBaseId?: string,
): Promise<UsageSummaryDTO | null> {
  try {
    const qs = knowledgeBaseId
      ? `?knowledgeBaseId=${encodeURIComponent(knowledgeBaseId)}`
      : '';
    const res = await fetch(`${API_BASE_URL}/usage/summary${qs}`, {
      cache: 'no-store',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) return null;
    return (await res.json()) as UsageSummaryDTO;
  } catch {
    return null;
  }
}

export async function fetchUsageTimeseries(
  knowledgeBaseId?: string,
  days = 30,
): Promise<UsageTimeseriesDTO | null> {
  try {
    const params = new URLSearchParams({ days: String(days) });
    if (knowledgeBaseId) params.set('knowledgeBaseId', knowledgeBaseId);
    const res = await fetch(`${API_BASE_URL}/usage/timeseries?${params.toString()}`, {
      cache: 'no-store',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) return null;
    return (await res.json()) as UsageTimeseriesDTO;
  } catch {
    return null;
  }
}

export async function fetchEvaluationRuns(knowledgeBaseId?: string): Promise<EvaluationRunDTO[]> {
  try {
    const qs = knowledgeBaseId ? `?knowledgeBaseId=${encodeURIComponent(knowledgeBaseId)}` : '';
    const res = await fetch(`${API_BASE_URL}/evaluation/runs${qs}`, {
      cache: 'no-store',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) return [];
    return (await res.json()) as EvaluationRunDTO[];
  } catch {
    return [];
  }
}

export async function runEvaluationSuite(payload: {
  knowledgeBaseId: string;
  name?: string;
  mode?: RagExecutionMode;
  llmConfig?: UserLLMConfigDTO;
  testCases: EvaluationTestCaseDTO[];
}): Promise<EvaluationRunDTO | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/evaluation/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return (await res.json()) as EvaluationRunDTO;
  } catch {
    return null;
  }
}

export async function fetchApiKeys(): Promise<ApiKeyDTO[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/auth/api-keys`, {
      cache: 'no-store',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) return [];
    return (await res.json()) as ApiKeyDTO[];
  } catch {
    return [];
  }
}

export async function createApiKey(name: string): Promise<CreateApiKeyResponseDTO | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/auth/api-keys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) return null;
    return (await res.json()) as CreateApiKeyResponseDTO;
  } catch {
    return null;
  }
}

export async function revokeApiKey(id: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE_URL}/auth/api-keys/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchMcpConnections(): Promise<McpServerConnectionDTO[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/mcp/connections`, {
      cache: 'no-store',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) return [];
    return (await res.json()) as McpServerConnectionDTO[];
  } catch {
    return [];
  }
}

export async function createMcpConnection(payload: {
  name: string;
  url: string;
  transportType: 'streamable_http' | 'sse';
}): Promise<McpServerConnectionDTO | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/mcp/connections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return (await res.json()) as McpServerConnectionDTO;
  } catch {
    return null;
  }
}

export async function syncMcpConnection(id: string): Promise<McpServerConnectionDTO | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/mcp/connections/${id}/sync`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) return null;
    return (await res.json()) as McpServerConnectionDTO;
  } catch {
    return null;
  }
}

export async function toggleMcpConnection(
  id: string,
  enabled: boolean,
): Promise<McpServerConnectionDTO | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/mcp/connections/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ enabled }),
    });
    if (!res.ok) return null;
    return (await res.json()) as McpServerConnectionDTO;
  } catch {
    return null;
  }
}

export async function deleteMcpConnection(id: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE_URL}/mcp/connections/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchConnectors(kbId: string): Promise<DataConnectorDTO[]> {
  try {
    const res = await fetch(
      `${API_BASE_URL}/connectors?knowledgeBaseId=${encodeURIComponent(kbId)}`,
      { cache: 'no-store', headers: { ...getAuthHeaders() } },
    );
    if (!res.ok) return [];
    return (await res.json()) as DataConnectorDTO[];
  } catch {
    return [];
  }
}

export async function createConnector(payload: {
  knowledgeBaseId: string;
  name: string;
  type: ConnectorType;
  config: Record<string, unknown>;
  syncCron?: string;
}): Promise<DataConnectorDTO | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/connectors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return (await res.json()) as DataConnectorDTO;
  } catch {
    return null;
  }
}

export async function triggerConnectorSync(id: string): Promise<DataConnectorDTO | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/connectors/${id}/sync`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) return null;
    return (await res.json()) as DataConnectorDTO;
  } catch {
    return null;
  }
}

export async function deleteConnector(id: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE_URL}/connectors/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface RagStreamCallbacks {
  onMeta?: (meta: {
    conversationId?: string;
    rewrittenQuery?: string;
    executionMode?: RagExecutionMode;
    modelUsed?: string;
  }) => void;
  onAgentStep?: (step: AgentStepDTO) => void;
  onApprovalRequired?: (approval: {
    threadId: string;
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
    },
  ) => void;
  onError: (err: string) => void;
}

async function consumeRagSseStream(
  res: Response,
  callbacks: RagStreamCallbacks,
): Promise<void> {
  if (!res.ok || !res.body) {
    callbacks.onError(`RAG service responded with status ${res.status}`);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonStr = trimmed.replace(/^data:\s*/, '');
      try {
        const event = JSON.parse(jsonStr) as RagStreamEvent;
        if (event.type === 'meta') {
          callbacks.onMeta?.({
            conversationId: event.conversationId,
            rewrittenQuery: event.rewrittenQuery,
            executionMode: event.executionMode,
            modelUsed: event.modelUsed,
          });
        } else if (event.type === 'agent_step') {
          callbacks.onAgentStep?.(event.step);
        } else if (event.type === 'approval_required') {
          callbacks.onApprovalRequired?.({
            threadId: event.threadId,
            conversationId: event.conversationId,
            stepId: event.stepId,
            toolName: event.toolName,
            toolArgs: event.toolArgs,
            rationale: event.rationale,
          });
        } else if (event.type === 'token') {
          callbacks.onToken(event.token);
        } else if (event.type === 'citations') {
          callbacks.onCitations(event.citations);
        } else if (event.type === 'done') {
          callbacks.onDone(event.latencyMs, {
            conversationId: event.conversationId,
            groundednessScore: event.groundednessScore,
            executionMode: event.executionMode,
            modelUsed: event.modelUsed,
            tokensUsed: event.tokensUsed,
            estimatedCostUsd: event.estimatedCostUsd,
            stageLatencies: event.stageLatencies,
            cacheHit: event.cacheHit,
          });
        } else if (event.type === 'error') {
          callbacks.onError(event.message);
        }
      } catch {
        // Ignore malformed chunk
      }
    }
  }
}

export async function streamRag(
  req: RagQueryRequestDTO,
  callbacks: RagStreamCallbacks,
): Promise<void> {
  try {
    const res = await fetch(`${API_BASE_URL}/rag/query/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(req),
    });
    await consumeRagSseStream(res, callbacks);
  } catch (err) {
    callbacks.onError(err instanceof Error ? err.message : 'Connection failed');
  }
}

export async function resumeRagQuery(
  req: RagResumeRequestDTO,
  callbacks: RagStreamCallbacks,
): Promise<void> {
  try {
    const res = await fetch(`${API_BASE_URL}/rag/query/resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(req),
    });
    await consumeRagSseStream(res, callbacks);
  } catch (err) {
    callbacks.onError(err instanceof Error ? err.message : 'Resume failed');
  }
}

export async function streamWidgetQuery(
  shareToken: string,
  payload: { query: string; topK?: number; history?: Array<{ role: 'user' | 'assistant'; content: string }> },
  callbacks: RagStreamCallbacks,
): Promise<void> {
  try {
    const res = await fetch(`${API_BASE_URL}/widget/${encodeURIComponent(shareToken)}/query/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    await consumeRagSseStream(res, callbacks);
  } catch (err) {
    callbacks.onError(err instanceof Error ? err.message : 'Connection failed');
  }
}

