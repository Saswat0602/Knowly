import { z } from 'zod';
import {
  ChatMessage,
  ChatCompletionOptions,
  ChatCompletionResult,
  ILLMProvider,
  IEmbeddingProvider,
} from '../interfaces/llm.interface';

export class MockAIProvider implements ILLMProvider, IEmbeddingProvider {
  readonly providerName = 'mock';
  readonly dimensions: number;

  constructor(dimensions = 1536) {
    this.dimensions = dimensions;
  }

  async chatCompletion(
    messages: ChatMessage[],
    _options?: ChatCompletionOptions,
  ): Promise<ChatCompletionResult> {
    const lastMessage = messages[messages.length - 1];
    const userPrompt = lastMessage?.content ?? '';
    const content = `[Mock AI Response] Echoing query: ${userPrompt.slice(0, 100)}`;

    return {
      content,
      usage: {
        promptTokens: 25,
        completionTokens: 15,
        totalTokens: 40,
      },
      finishReason: 'stop',
    };
  }

  async *streamChatCompletion(
    _messages: ChatMessage[],
    _options?: ChatCompletionOptions,
  ): AsyncIterable<string> {
    const words = ['[Mock]', 'Streaming', 'response', 'for', 'testing', 'connectivity.'];
    for (const word of words) {
      yield `${word} `;
    }
  }

  async structuredOutput<T>(
    _messages: ChatMessage[],
    schema: z.ZodSchema<T>,
    _options?: ChatCompletionOptions,
  ): Promise<T> {
    const emptyObject = {} as unknown;
    return schema.parse(emptyObject);
  }

  async embedQuery(_text: string): Promise<number[]> {
    return Array.from({ length: this.dimensions }, (_, i) => Math.sin(i * 0.1));
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    return Promise.all(texts.map(() => this.embedQuery('')));
  }
}
