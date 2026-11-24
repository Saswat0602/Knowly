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

  private synthesizeRagResponse(userPrompt: string): string {
    if (userPrompt.includes('No relevant documents were found')) {
      return 'Based on the provided documents, I do not have sufficient information in this knowledge base to answer your question.';
    }

    if (userPrompt.includes('[Source 1')) {
      const sourceMatches = [...userPrompt.matchAll(/\[Source (\d+) \| ([^\]]+)\]:\n([^\n\r]+)/g)];
      if (sourceMatches.length > 0) {
        const points = sourceMatches.slice(0, 3).map((m) => {
          const num = m[1];
          const excerpt = (m[3] || '').trim().replace(/^#+\s*/, '').slice(0, 140);
          return `• ${excerpt} [${num}]`;
        });
        return `Based on the knowledge base documents:\n\n${points.join('\n\n')}\n\nAll details above are directly attributed to the indexed source documents.`;
      }
      return 'Based on the indexed documents [1], the platform coordinates ingestion and retrieval through BullMQ, ChromaDB, and pgvector with strict source citations.';
    }

    return `[Mock AI] Analysis of query: "${userPrompt.slice(0, 80)}"`;
  }

  async chatCompletion(
    messages: ChatMessage[],
    _options?: ChatCompletionOptions,
  ): Promise<ChatCompletionResult> {
    const lastMessage = messages[messages.length - 1];
    const userPrompt = lastMessage?.content ?? '';
    const content = this.synthesizeRagResponse(userPrompt);

    return {
      content,
      usage: {
        promptTokens: Math.ceil(userPrompt.length / 4),
        completionTokens: Math.ceil(content.length / 4),
        totalTokens: Math.ceil((userPrompt.length + content.length) / 4),
      },
      finishReason: 'stop',
    };
  }

  async *streamChatCompletion(
    messages: ChatMessage[],
    _options?: ChatCompletionOptions,
  ): AsyncIterable<string> {
    const lastMessage = messages[messages.length - 1];
    const userPrompt = lastMessage?.content ?? '';
    const content = this.synthesizeRagResponse(userPrompt);

    const words = content.split(' ');
    for (let i = 0; i < words.length; i++) {
      const space = i < words.length - 1 ? ' ' : '';
      yield `${words[i]}${space}`;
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
