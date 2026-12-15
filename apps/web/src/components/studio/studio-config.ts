import {
  AgentStepDTO,
  DeepResearchReportDTO,
  LLMProviderType,
  RagCitationDTO,
  RagExecutionMode,
  StageLatenciesDTO,
  TokenUsageDTO,
  UserLLMConfigDTO,
} from '@knowly/shared';

export interface PendingToolApprovalUI {
  threadId: string;
  approvalId?: string;
  conversationId?: string;
  stepId: string;
  toolName: string;
  toolArgs: Record<string, unknown>;
  rationale?: string;
  query: string;
}

export interface StudioChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  executionMode?: RagExecutionMode;
  modelUsed?: string;
  rewrittenQuery?: string;
  citations?: RagCitationDTO[];
  agentSteps?: AgentStepDTO[];
  researchReport?: DeepResearchReportDTO;
  pendingApproval?: PendingToolApprovalUI;
  groundednessScore?: number;
  latencyMs?: number;
  tokensUsed?: TokenUsageDTO;
  estimatedCostUsd?: number;
  stageLatencies?: StageLatenciesDTO;
  cacheHit?: 'exact' | 'semantic';
  isStreaming?: boolean;
}

export interface ProviderOption {
  id: LLMProviderType;
  name: string;
  badge: string;
  placeholder: string;
  docsUrl?: string;
  docsLabel?: string;
  models: { id: string; name: string }[];
}

export const PROVIDER_OPTIONS: ProviderOption[] = [
  {
    id: 'anthropic',
    name: 'Claude (Anthropic)',
    badge: 'Flagship Reasoning',
    placeholder: 'sk-ant-... (Get key from console.anthropic.com)',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    docsLabel: 'Get Anthropic Key',
    models: [
      { id: 'claude-3-5-sonnet-latest', name: 'Claude 3.5 Sonnet' },
      { id: 'claude-3-7-sonnet-20250219', name: 'Claude 3.7 Sonnet' },
      { id: 'claude-sonnet-4-20250514', name: 'Claude Sonnet 4' },
      { id: 'claude-3-5-haiku-latest', name: 'Claude 3.5 Haiku' },
    ],
  },
  {
    id: 'groq',
    name: 'Groq',
    badge: 'Ultra-Fast LPU',
    placeholder: 'gsk_... (Get free key from console.groq.com)',
    docsUrl: 'https://console.groq.com/keys',
    docsLabel: 'Get Free Groq Key',
    models: [
      { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B Versatile (Fastest)' },
      { id: 'llama-3.1-8b-instant', name: 'Llama 3.1 8B Instant' },
      { id: 'deepseek-r1-distill-llama-70b', name: 'DeepSeek R1 Distill Llama 70B' },
      { id: 'mixtral-8x7b-32768', name: 'Mixtral 8x7B (32k Context)' },
    ],
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    badge: 'Google AI Studio',
    placeholder: 'AIzaSy... (Get free key from aistudio.google.com)',
    docsUrl: 'https://aistudio.google.com/app/apikey',
    docsLabel: 'Get Free Gemini Key',
    models: [
      { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash (Recommended)' },
      { id: 'gemini-1.5-flash', name: 'Gemini 1.5 Flash' },
      { id: 'gemini-1.5-pro', name: 'Gemini 1.5 Pro' },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    badge: '200+ Models',
    placeholder: 'sk-or-v1-... (Get key from openrouter.ai/keys)',
    docsUrl: 'https://openrouter.ai/keys',
    docsLabel: 'Get OpenRouter Key',
    models: [
      { id: 'meta-llama/llama-3.3-70b-instruct', name: 'Llama 3.3 70B Instruct' },
      { id: 'google/gemini-2.0-flash-001', name: 'Gemini 2.0 Flash' },
      { id: 'deepseek/deepseek-chat', name: 'DeepSeek V3' },
      { id: 'anthropic/claude-3.5-sonnet', name: 'Claude 3.5 Sonnet' },
      { id: 'openai/gpt-4o-mini', name: 'GPT-4o Mini' },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    badge: 'Official API',
    placeholder: 'sk-proj-... (Get key from platform.openai.com)',
    models: [
      { id: 'gpt-4o-mini', name: 'GPT-4o Mini (Cost Effective)' },
      { id: 'gpt-4o', name: 'GPT-4o Flagship' },
    ],
  },
  {
    id: 'custom',
    name: 'Custom / Local',
    badge: 'Ollama / vLLM',
    placeholder: 'Bearer token (optional for Ollama)',
    models: [
      { id: 'llama3.2', name: 'Ollama: llama3.2' },
      { id: 'mistral', name: 'Ollama: mistral' },
      { id: 'custom', name: 'Custom Model ID' },
    ],
  },
  {
    id: 'mock',
    name: 'Offline Mock',
    badge: 'Zero-Cost Local',
    placeholder: 'No key needed',
    models: [{ id: 'mock', name: 'Deterministic Local Synthesizer' }],
  },
];

export const QUICK_PROMPTS = [
  'What database and vector store does Knowly use?',
  'Explain the document ingestion and chunking pipeline',
  'What are the key technical specifications of Knowly?',
  'Summarize the uploaded engineering documents',
];

export const AGENT_QUICK_PROMPTS = [
  'List all indexed documents and compare the ingestion pipeline vs vector retrieval',
  'Explain ChromaDB and pgvector usage and calculate 384 * 4 bytes per vector',
  'Compare semantic vector search with full-text search and cross-encoder reranking',
  'List the workspace documents and summarize their architecture specifications',
];

export const DEEP_RESEARCH_QUICK_PROMPTS = [
  'Conduct a comprehensive audit comparing ChromaDB and pgvector trade-offs across our docs',
  'Investigate authentication, RBAC, and Key Vault encryption practices across workspace files',
  'Synthesize our ingestion, chunking, and SSRF protection architecture with verification notes',
  'Check for any conflicting specifications or latency assumptions across uploaded architecture docs',
];

export function formatActiveModelDisplay(config: UserLLMConfigDTO): {
  providerLabel: string;
  modelLabel: string;
  isMock: boolean;
  hasKey: boolean;
} {
  const providerDef = PROVIDER_OPTIONS.find((p) => p.id === config.provider);
  const hasKey = Boolean(config.apiKey?.trim());
  const isMock = config.provider === 'mock' || (!hasKey && config.provider !== 'custom');
  const effectiveProvider = isMock ? 'Offline Mock' : providerDef?.name || config.provider;
  const presetModel = providerDef?.models.find((m) => m.id === config.model)?.name;
  const modelLabel = isMock
    ? 'Local Synthesizer'
    : presetModel || config.model || providerDef?.models[0]?.name || 'Default';

  return { providerLabel: effectiveProvider, modelLabel, isMock, hasKey };
}

export function formatRecordedModelLabel(modelUsed?: string): string | null {
  if (!modelUsed) return null;
  const [, ...rest] = modelUsed.split('/');
  const rawModel = rest.length > 0 ? rest.join('/') : modelUsed;
  if (rawModel === 'mock-synthesizer') return 'Local Mock';
  for (const p of PROVIDER_OPTIONS) {
    const found = p.models.find((m) => m.id === rawModel);
    if (found) return found.name;
  }
  return rawModel;
}

