import { AgentStepDTO, LLMProviderType, RagCitationDTO, RagExecutionMode } from '@knowly/shared';

export interface StudioChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  executionMode?: RagExecutionMode;
  rewrittenQuery?: string;
  citations?: RagCitationDTO[];
  agentSteps?: AgentStepDTO[];
  groundednessScore?: number;
  latencyMs?: number;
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

