import { z } from 'zod';
import OpenAI from 'openai';
import {
  ChatMessage,
  ChatCompletionOptions,
  ChatCompletionResult,
  ILLMProvider,
  IEmbeddingProvider,
} from '../interfaces/llm.interface';

function mapToOpenAIMessage(m: ChatMessage): OpenAI.ChatCompletionMessageParam {
  if (m.role === 'tool') {
    return {
      role: 'tool',
      content: m.content,
      tool_call_id: m.toolCallId ?? 'unknown_tool_call_id',
    };
  }
  if (m.role === 'system') {
    return { role: 'system', content: m.content };
  }
  if (m.role === 'assistant') {
    return { role: 'assistant', content: m.content };
  }
  return { role: 'user', content: m.content };
}

export class OpenAIProvider implements ILLMProvider, IEmbeddingProvider {
  readonly providerName = 'openai';
  readonly modelName: string;
  readonly dimensions: number;
  private readonly client: OpenAI;
  private readonly chatModel: string;
  private readonly embeddingModel: string;

  constructor(options?: {
    apiKey?: string;
    chatModel?: string;
    embeddingModel?: string;
    dimensions?: number;
  }) {
    this.client = new OpenAI({
      apiKey: options?.apiKey ?? process.env.OPENAI_API_KEY,
    });
    this.chatModel = options?.chatModel ?? 'gpt-4o-mini';
    this.modelName = this.chatModel;
    this.embeddingModel = options?.embeddingModel ?? 'text-embedding-3-small';
    this.dimensions = options?.dimensions ?? 1536;
  }

  async chatCompletion(
    messages: ChatMessage[],
    options?: ChatCompletionOptions,
  ): Promise<ChatCompletionResult> {
    const response = await this.client.chat.completions.create({
      model: this.chatModel,
      messages: messages.map(mapToOpenAIMessage),
      temperature: options?.temperature ?? 0.7,
      max_tokens: options?.maxTokens,
      stop: options?.stop,
      response_format: options?.responseFormat === 'json_object' ? { type: 'json_object' } : undefined,
    });

    const choice = response.choices[0];
    const content = choice?.message.content ?? '';

    return {
      content,
      usage: {
        promptTokens: response.usage?.prompt_tokens ?? 0,
        completionTokens: response.usage?.completion_tokens ?? 0,
        totalTokens: response.usage?.total_tokens ?? 0,
      },
      finishReason: (choice?.finish_reason as ChatCompletionResult['finishReason']) ?? 'other',
    };
  }

  async *streamChatCompletion(
    messages: ChatMessage[],
    options?: ChatCompletionOptions,
  ): AsyncIterable<string> {
    const stream = await this.client.chat.completions.create({
      model: this.chatModel,
      messages: messages.map(mapToOpenAIMessage),
      temperature: options?.temperature ?? 0.7,
      max_tokens: options?.maxTokens,
      stream: true,
    });

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta.content;
      if (delta) {
        yield delta;
      }
    }
  }

  async structuredOutput<T>(
    messages: ChatMessage[],
    schema: z.ZodSchema<T>,
    options?: ChatCompletionOptions,
  ): Promise<T> {
    const response = await this.chatCompletion(messages, {
      ...options,
      responseFormat: 'json_object',
    });

    const parsedJson = JSON.parse(response.content);
    return schema.parse(parsedJson);
  }

  async embedQuery(text: string): Promise<number[]> {
    const result = await this.client.embeddings.create({
      model: this.embeddingModel,
      input: text,
      dimensions: this.dimensions,
    });
    const embedding = result.data[0]?.embedding;
    if (!embedding) {
      throw new Error('Failed to generate embedding for text');
    }
    return embedding;
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const result = await this.client.embeddings.create({
      model: this.embeddingModel,
      input: texts,
      dimensions: this.dimensions,
    });
    return result.data.map((item) => item.embedding);
  }
}
