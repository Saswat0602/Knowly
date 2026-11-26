import { ILLMProvider } from '../interfaces/llm.interface';
import { AnthropicProvider } from './anthropic.provider';
import { OpenAIProvider } from './openai.provider';
import { OpenRouterProvider } from './openrouter.provider';
import { GroqProvider } from './groq.provider';
import { GoogleGeminiProvider } from './gemini.provider';
import { MockAIProvider } from './mock.provider';

export interface DynamicLLMConfig {
  provider: 'anthropic' | 'openrouter' | 'groq' | 'gemini' | 'openai' | 'custom' | 'mock';
  apiKey?: string;
  model?: string;
  baseURL?: string;
}

export function createDynamicLLMProvider(config?: DynamicLLMConfig): ILLMProvider {
  if (!config) {
    return new MockAIProvider();
  }

  const { provider, apiKey, model, baseURL } = config;

  switch (provider) {
    case 'anthropic':
      return new AnthropicProvider({ apiKey, model });
    case 'groq':
      return new GroqProvider({ apiKey, model });
    case 'gemini':
      return new GoogleGeminiProvider({ apiKey, model });
    case 'openrouter':
      return new OpenRouterProvider({ apiKey, model });
    case 'openai':
      return new OpenAIProvider({ apiKey, chatModel: model });
    case 'custom':
      if (baseURL) {
        // Custom OpenAI-compatible server (Ollama, vLLM, LMStudio, etc.)
        return new OpenRouterProvider({
          apiKey: apiKey || 'dummy-key',
          model: model || 'default',
          baseURL,
        });
      }
      return new MockAIProvider();
    case 'mock':
    default:
      return new MockAIProvider();
  }
}

