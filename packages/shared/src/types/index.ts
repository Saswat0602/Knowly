import { DocumentFormat, DocumentStatus, UserRole } from '../enums/index.js';
export * from './internal.types.js';

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta?: {
    timestamp: string;
    requestId?: string;
  };
}

export interface PaginationParams {
  page?: number;
  limit?: number;
  search?: string;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface HealthCheckResponse {
  status: 'ok' | 'degraded' | 'error';
  service: string;
  version: string;
  timestamp: string;
  uptimeSeconds: number;
  details?: Record<string, unknown>;
}

export interface OrganizationDTO {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserDTO {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  organizationId: string;
  createdAt: string;
}

export interface AuthSessionDTO {
  accessToken: string;
  user: UserDTO;
  organization: {
    id: string;
    name: string;
    slug: string;
  };
}

export type EmbeddingProviderType = 'local' | 'openai' | 'ollama';

export interface KnowledgeBaseDTO {
  id: string;
  name: string;
  description?: string;
  systemPrompt?: string;
  defaultTemperature?: number;
  publicShareToken?: string;
  embeddingProvider?: EmbeddingProviderType;
  embeddingModel?: string;
  embeddingDimensions?: number;
  organizationId: string;
  documentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublicWidgetInfoDTO {
  knowledgeBaseId: string;
  name: string;
  description?: string;
  documentCount: number;
}

export interface DocumentMetadata {
  pageCount?: number;
  fileSizeBytes: number;
  mimeType: string;
  originalFilename: string;
  checksum?: string;
  customAttributes?: Record<string, string | number | boolean>;
}

export interface DocumentDTO {
  id: string;
  title: string;
  knowledgeBaseId: string;
  fileKey: string;
  format: DocumentFormat;
  status: DocumentStatus;
  errorMessage?: string;
  allowedRoles?: UserRole[];
  metadata: DocumentMetadata;
  chunkCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChunkMetadata {
  chunkIndex: number;
  pageNumber?: number;
  startChar?: number;
  endChar?: number;
  tokenCount: number;
  headingPath?: string[];
  parentContent?: string;
}

export interface DocumentChunkDTO {
  id: string;
  documentId: string;
  content: string;
  chunkIndex: number;
  tokenCount: number;
  pageNumber?: number;
  metadata: ChunkMetadata;
  createdAt: string;
}

export interface DocumentIngestionJobData {
  documentId: string;
  knowledgeBaseId: string;
  organizationId: string;
  fileKey: string;
  format: DocumentFormat;
  originalFilename: string;
}

export interface ConnectorSyncJobData {
  connectorId: string;
  knowledgeBaseId: string;
  organizationId: string;
}

export interface ApiKeyDTO {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt?: string;
  expiresAt?: string;
  revokedAt?: string;
  createdAt: string;
}

export interface CreateApiKeyResponseDTO {
  apiKey: ApiKeyDTO;
  rawKey: string;
}

export interface McpToolSummaryDTO {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface McpServerConnectionDTO {
  id: string;
  name: string;
  transportType: 'streamable_http' | 'sse';
  url: string;
  enabled: boolean;
  hasCustomHeaders: boolean;
  lastSyncedTools: McpToolSummaryDTO[];
  lastError?: string;
  lastSyncedAt?: string;
  createdAt: string;
}

export interface DataConnectorDTO {
  id: string;
  knowledgeBaseId: string;
  name: string;
  type: 'WEB_URL' | 'SITEMAP' | 'GITHUB' | 'NOTION' | 'GOOGLE_DRIVE';
  config: Record<string, unknown>;
  syncCron?: string;
  status: string;
  lastError?: string;
  lastSyncAt?: string;
  documentCount?: number;
  createdAt: string;
}

export interface RagCitationDTO {
  citationId: number;
  documentId: string;
  documentTitle: string;
  pageNumber?: number;
  contentExcerpt: string;
  relevanceScore: number;
}

export type LLMProviderType =
  | 'anthropic'
  | 'openrouter'
  | 'groq'
  | 'gemini'
  | 'openai'
  | 'custom'
  | 'mock';

export interface UserLLMConfigDTO {
  provider: LLMProviderType;
  apiKey?: string;
  model?: string;
  baseURL?: string;
}

export interface WorkspaceProviderConfigDTO {
  id: string;
  organizationId: string;
  provider: LLMProviderType;
  model?: string;
  baseURL?: string;
  hasApiKey: boolean;
  maskedApiKey?: string;
  monthlyBudgetUsd?: number;
  updatedAt: string;
}

export interface AuditLogDTO {
  id: string;
  organizationId: string;
  userId?: string;
  actorType: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  requestId?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface ConversationHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export type RagExecutionMode = 'standard' | 'agent' | 'deep_research';

export interface DeepResearchFindingDTO {
  claim: string;
  sourceUrl: string;
  sourceTitle?: string;
  sourceType: 'kb' | 'web';
  evidenceSnippet: string;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  conflictNote?: string;
}

export interface DeepResearchContradictionDTO {
  topic: string;
  claimA: string;
  sourceA: string;
  claimB: string;
  sourceB: string;
}

export interface DeepResearchSourceDTO {
  url: string;
  title: string;
  sourceType: 'kb' | 'web';
  documentId?: string;
  snippet?: string;
}

export interface DeepResearchReportDTO {
  topic: string;
  summary: string;
  keyFindings: DeepResearchFindingDTO[];
  contradictions: DeepResearchContradictionDTO[];
  sources: DeepResearchSourceDTO[];
  conclusion: string;
  loopsUsed: number;
  verificationScore: number;
  rejectedClaimsCount?: number;
  webSearchUsed?: boolean;
}

export type AgentStepType =
  | 'plan'
  | 'decompose'
  | 'tool_call'
  | 'tool_result'
  | 'evaluate'
  | 'reformulate'
  | 'synthesize';

export type AgentStepStatus = 'running' | 'completed' | 'failed';

export interface AgentStepDTO {
  id: string;
  stepNumber: number;
  type: AgentStepType;
  title: string;
  detail?: string;
  toolName?: string;
  toolArgs?: Record<string, unknown>;
  resultSummary?: string;
  status: AgentStepStatus;
  durationMs?: number;
  timestamp: string;
}

export interface StageLatenciesDTO {
  queryRewriteMs?: number;
  retrievalMs?: number;
  rerankMs?: number;
  llmMs?: number;
}

export interface TokenUsageDTO {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd?: number;
}

export interface UsageSummaryDTO {
  organizationId: string;
  knowledgeBaseId?: string;
  windowDays: number;
  totalMessages: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  avgLatencyMs: number;
  avgGroundednessScore: number;
}

export interface UsageDailyBucketDTO {
  date: string;
  messages: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
}

export interface UsageModelBreakdownDTO {
  modelUsed: string;
  messages: number;
  totalTokens: number;
  estimatedCostUsd: number;
  avgLatencyMs: number;
}

export interface LatencyPercentilePairDTO {
  p50Ms: number;
  p95Ms: number;
}

export interface StageLatencyPercentilesDTO {
  queryRewrite: LatencyPercentilePairDTO;
  retrieval: LatencyPercentilePairDTO;
  rerank: LatencyPercentilePairDTO;
  totalLatency: LatencyPercentilePairDTO;
}

export interface UsageTimeseriesDTO {
  organizationId: string;
  knowledgeBaseId?: string;
  windowDays: number;
  daily: UsageDailyBucketDTO[];
  byModel: UsageModelBreakdownDTO[];
  percentiles: StageLatencyPercentilesDTO;
}

export interface EvaluationTestCaseDTO {
  query: string;
  expectedAnswerKeywords?: string[];
  expectedCitationDocumentIds?: string[];
}

export interface EvaluationTestCaseResultDTO {
  query: string;
  answer: string;
  citationDocumentIds: string[];
  contextRecall: number;
  citationAccuracy: number;
  groundednessScore: number;
  latencyMs: number;
  passed: boolean;
}

export interface EvaluationRunDTO {
  id: string;
  knowledgeBaseId: string;
  organizationId: string;
  name: string;
  executionMode: RagExecutionMode;
  modelUsed?: string;
  totalCases: number;
  passed: number;
  failed: number;
  avgContextRecall: number;
  avgCitationAccuracy: number;
  avgGroundednessScore: number;
  avgLatencyMs: number;
  results: EvaluationTestCaseResultDTO[];
  createdAt: string;
}

export interface ConversationMessageDTO {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  executionMode?: RagExecutionMode;
  modelUsed?: string;
  rewrittenQuery?: string;
  citations?: RagCitationDTO[];
  agentSteps?: AgentStepDTO[];
  researchReport?: DeepResearchReportDTO;
  groundednessScore?: number;
  latencyMs?: number;
  tokensUsed?: TokenUsageDTO;
  estimatedCostUsd?: number;
  stageLatencies?: StageLatenciesDTO;
  createdAt: string;
}

export interface ConversationDTO {
  id: string;
  title: string;
  knowledgeBaseId: string;
  organizationId: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
  messages?: ConversationMessageDTO[];
}

export interface RagQueryRequestDTO {
  knowledgeBaseId: string;
  query: string;
  mode?: RagExecutionMode;
  durable?: boolean;
  maxAgentSteps?: number;
  topK?: number;
  minScore?: number;
  stream?: boolean;
  enableHybrid?: boolean;
  enableReranking?: boolean;
  enableQueryRewrite?: boolean;
  enableWebSearch?: boolean;
  conversationId?: string;
  persistConversation?: boolean;
  history?: ConversationHistoryTurn[];
  documentIds?: string[];
  llmConfig?: UserLLMConfigDTO;
}

export interface RagResumeRequestDTO {
  knowledgeBaseId: string;
  threadId: string;
  approvalId?: string;
  conversationId?: string;
  query: string;
  approved: boolean;
  feedback?: string;
  editedArgs?: Record<string, unknown>;
  llmConfig?: UserLLMConfigDTO;
}

export interface RagQueryResponseDTO {
  answer: string;
  citations: RagCitationDTO[];
  latencyMs: number;
  executionMode?: RagExecutionMode;
  modelUsed?: string;
  conversationId?: string;
  rewrittenQuery?: string;
  agentSteps?: AgentStepDTO[];
  researchReport?: DeepResearchReportDTO;
  groundednessScore?: number;
  tokensUsed?: TokenUsageDTO;
  estimatedCostUsd?: number;
  stageLatencies?: StageLatenciesDTO;
  cacheHit?: 'exact' | 'semantic';
  knowledgeBaseId: string;
}

export type RagStreamEvent =
  | {
      type: 'meta';
      conversationId?: string;
      rewrittenQuery?: string;
      executionMode?: RagExecutionMode;
      modelUsed?: string;
      cacheHit?: 'exact' | 'semantic';
    }
  | { type: 'agent_step'; step: AgentStepDTO }
  | { type: 'research_report'; report: DeepResearchReportDTO }
  | {
      type: 'approval_required';
      threadId: string;
      approvalId?: string;
      conversationId?: string;
      stepId: string;
      toolName: string;
      toolArgs: Record<string, unknown>;
      rationale?: string;
    }
  | { type: 'token'; token: string }
  | { type: 'citations'; citations: RagCitationDTO[] }
  | {
      type: 'done';
      latencyMs: number;
      conversationId?: string;
      groundednessScore?: number;
      executionMode?: RagExecutionMode;
      modelUsed?: string;
      tokensUsed?: TokenUsageDTO;
      estimatedCostUsd?: number;
      stageLatencies?: StageLatenciesDTO;
      cacheHit?: 'exact' | 'semantic';
      researchReport?: DeepResearchReportDTO;
    }
  | { type: 'error'; message: string };


