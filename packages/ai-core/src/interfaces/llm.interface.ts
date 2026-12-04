import { z } from 'zod';

export type MessageRole = 'system' | 'user' | 'assistant' | 'tool';

export interface ChatMessage {
  role: MessageRole;
  content: string;
  name?: string;
  toolCallId?: string;
}

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface ChatCompletionOptions {
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  stop?: string[];
  responseFormat?: 'text' | 'json_object';
  onUsage?: (usage: TokenUsage) => void;
}

export interface ChatCompletionResult {
  content: string;
  usage: TokenUsage;
  finishReason: 'stop' | 'length' | 'tool_calls' | 'content_filter' | 'other';
}

export interface ILLMProvider {
  readonly providerName: string;
  readonly modelName: string;
  chatCompletion(messages: ChatMessage[], options?: ChatCompletionOptions): Promise<ChatCompletionResult>;
  streamChatCompletion(messages: ChatMessage[], options?: ChatCompletionOptions): AsyncIterable<string>;
  structuredOutput<T>(messages: ChatMessage[], schema: z.ZodSchema<T>, options?: ChatCompletionOptions): Promise<T>;
}

export interface IEmbeddingProvider {
  readonly providerName: string;
  readonly dimensions: number;
  embedQuery(text: string): Promise<number[]>;
  embedDocuments(texts: string[]): Promise<number[][]>;
}

export interface PromptVariableValues {
  [key: string]: string | number | boolean;
}

export interface IPromptTemplate<T extends PromptVariableValues = PromptVariableValues> {
  readonly template: string;
  readonly requiredVariables: string[];
  format(variables: T): string;
}

