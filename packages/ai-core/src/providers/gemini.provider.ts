import { z } from 'zod';
import OpenAI from 'openai';
import {
  ChatMessage,
  ChatCompletionOptions,
  ChatCompletionResult,
  ILLMProvider,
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

export class GoogleGeminiProvider implements ILLMProvider {
  readonly providerName = 'gemini';
  readonly modelName: string;
  private readonly client: OpenAI;
  private readonly model: string;

  constructor(options?: { apiKey?: string; model?: string }) {
    const apiKey = options?.apiKey ?? process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
    this.client = new OpenAI({
      baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
      apiKey: apiKey,
    });
    this.model = options?.model ?? process.env.GEMINI_MODEL ?? 'gemini-2.0-flash';
    this.modelName = this.model;
  }

  async chatCompletion(
    messages: ChatMessage[],
    options?: ChatCompletionOptions,
  ): Promise<ChatCompletionResult> {
    const response = await this.client.chat.completions.create({
      model: this.model,
      messages: messages.map(mapToOpenAIMessage),
      temperature: options?.temperature ?? 0.2,
      max_tokens: options?.maxTokens ?? 1024,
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
      model: this.model,
      messages: messages.map(mapToOpenAIMessage),
      temperature: options?.temperature ?? 0.2,
      max_tokens: options?.maxTokens ?? 1024,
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
}

