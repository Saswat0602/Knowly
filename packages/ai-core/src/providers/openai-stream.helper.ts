import OpenAI from 'openai';
import { ChatCompletionOptions, ChatMessage } from '../interfaces/llm.interface.js';

function mapMessage(m: ChatMessage): OpenAI.Chat.Completions.ChatCompletionMessageParam {
  if (m.role === 'tool') {
    return { role: 'tool', content: m.content, tool_call_id: m.toolCallId ?? '' };
  }
  return { role: m.role, content: m.content };
}

/**
 * Shared streaming helper for OpenAI-SDK compatible providers (OpenAI, Groq, OpenRouter,
 * Anthropic, Gemini, and custom local endpoints). Requests `stream_options.include_usage`
 * and falls back cleanly if a custom endpoint rejects `stream_options`.
 */
export async function* streamOpenAICompatibleCompletion(
  client: OpenAI,
  model: string,
  messages: ChatMessage[],
  options: ChatCompletionOptions | undefined,
  defaultTemperature: number,
  defaultMaxTokens?: number,
): AsyncIterable<string> {
  const basePayload: OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming = {
    model,
    messages: messages.map(mapMessage),
    temperature: options?.temperature ?? defaultTemperature,
    max_tokens: options?.maxTokens ?? defaultMaxTokens,
    stream: true,
    stream_options: { include_usage: true },
  };

  let stream: AsyncIterable<OpenAI.Chat.Completions.ChatCompletionChunk>;
  try {
    stream = await client.chat.completions.create(basePayload);
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (!msg.includes('stream_options') && !msg.includes('include_usage')) {
      throw err;
    }
    const { stream_options: _ignored, ...fallbackPayload } = basePayload;
    stream = await client.chat.completions.create(fallbackPayload);
  }

  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta?.content;
    if (delta) {
      yield delta;
    }
    if (chunk.usage && options?.onUsage) {
      const promptTokens = chunk.usage.prompt_tokens ?? 0;
      const completionTokens = chunk.usage.completion_tokens ?? 0;
      options.onUsage({
        promptTokens,
        completionTokens,
        totalTokens: chunk.usage.total_tokens ?? promptTokens + completionTokens,
      });
    }
  }
}

