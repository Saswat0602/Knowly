import { z } from 'zod';
import {
  ChatCompletionOptions,
  ChatCompletionResult,
  ChatMessage,
  ILLMProvider,
} from '../interfaces/llm.interface.js';
import {
  CircuitBreaker,
  CircuitBreakerOptions,
  CircuitBreakerRegistry,
  globalCircuitBreakerRegistry,
  RetryOptions,
  withRetry,
  withTimeout,
} from '../resilience/circuit-breaker.js';

export interface ResilientLLMProviderOptions {
  primary: ILLMProvider;
  fallbacks?: ILLMProvider[];
  registry?: CircuitBreakerRegistry;
  timeoutMs?: number;
  retryOptions?: RetryOptions;
  breakerOptions?: Partial<Omit<CircuitBreakerOptions, 'name'>>;
  logger?: (message: string) => void;
}

/**
 * Decorator around ILLMProvider adding per-provider circuit breaking,
 * bounded retries, hard timeouts, and automatic provider fallback.
 */
export class ResilientLLMProvider implements ILLMProvider {
  private readonly primary: ILLMProvider;
  private readonly fallbacks: ILLMProvider[];
  private readonly registry: CircuitBreakerRegistry;
  private readonly timeoutMs: number;
  private readonly retryOptions: RetryOptions;
  private readonly breakerOptions: Partial<Omit<CircuitBreakerOptions, 'name'>>;
  private readonly logger?: (message: string) => void;
  private activeProvider: ILLMProvider;

  constructor(options: ResilientLLMProviderOptions) {
    this.primary = options.primary;
    this.fallbacks = options.fallbacks ?? [];
    this.registry = options.registry ?? globalCircuitBreakerRegistry;
    this.timeoutMs = options.timeoutMs ?? 45_000;
    this.retryOptions = options.retryOptions ?? {
      maxAttempts: 2,
      initialDelayMs: 250,
      maxDelayMs: 2000,
    };
    this.breakerOptions = options.breakerOptions ?? {
      failureThreshold: 5,
      resetTimeoutMs: 30_000,
      halfOpenMaxSuccesses: 2,
    };
    this.logger = options.logger;
    this.activeProvider = this.primary;
  }

  get providerName(): string {
    return this.activeProvider.providerName;
  }

  get modelName(): string {
    return this.activeProvider.modelName;
  }

  private getProviders(): ILLMProvider[] {
    return [this.primary, ...this.fallbacks];
  }

  private breakerFor(provider: ILLMProvider): CircuitBreaker {
    const key = `${provider.providerName}:${provider.modelName}`;
    return this.registry.getOrCreate(key, this.breakerOptions);
  }

  private async runWithFailover<T>(
    operationLabel: string,
    invoke: (provider: ILLMProvider) => Promise<T>,
  ): Promise<T> {
    const candidates = this.getProviders();
    const errors: string[] = [];

    for (let i = 0; i < candidates.length; i++) {
      const provider = candidates[i];
      if (!provider) continue;

      const breaker = this.breakerFor(provider);
      if (!breaker.canAttempt()) {
        errors.push(`${provider.providerName}/${provider.modelName}: circuit OPEN`);
        continue;
      }

      try {
        const result = await breaker.execute(() =>
          withRetry(
            () =>
              withTimeout(
                invoke(provider),
                this.timeoutMs,
                `${provider.providerName}/${provider.modelName} ${operationLabel}`,
              ),
            this.retryOptions,
          ),
        );
        this.activeProvider = provider;
        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`${provider.providerName}/${provider.modelName}: ${msg}`);
        if (i < candidates.length - 1) {
          this.logger?.(
            `LLM failover triggered after ${provider.providerName}/${provider.modelName} failed: ${msg}`,
          );
        }
      }
    }

    throw new Error(`All LLM providers failed (${errors.join(' | ')})`);
  }

  async chatCompletion(
    messages: ChatMessage[],
    options?: ChatCompletionOptions,
  ): Promise<ChatCompletionResult> {
    return this.runWithFailover('chatCompletion', (provider) =>
      provider.chatCompletion(messages, options),
    );
  }

  async structuredOutput<T>(
    messages: ChatMessage[],
    schema: z.ZodSchema<T>,
    options?: ChatCompletionOptions,
  ): Promise<T> {
    return this.runWithFailover('structuredOutput', (provider) =>
      provider.structuredOutput(messages, schema, options),
    );
  }

  async *streamChatCompletion(
    messages: ChatMessage[],
    options?: ChatCompletionOptions,
  ): AsyncIterable<string> {
    const candidates = this.getProviders();
    const errors: string[] = [];

    for (let i = 0; i < candidates.length; i++) {
      const provider = candidates[i];
      if (!provider) continue;

      const breaker = this.breakerFor(provider);
      if (!breaker.canAttempt()) {
        errors.push(`${provider.providerName}/${provider.modelName}: circuit OPEN`);
        continue;
      }

      breaker.markAttemptStarted();
      const iterator = provider.streamChatCompletion(messages, options)[Symbol.asyncIterator]();
      let emittedFirstToken = false;

      try {
        const firstChunk = await withTimeout(
          iterator.next(),
          this.timeoutMs,
          `${provider.providerName}/${provider.modelName} stream first token`,
        );

        this.activeProvider = provider;
        if (!firstChunk.done) {
          emittedFirstToken = true;
          yield firstChunk.value;
        }

        while (true) {
          const next = await withTimeout(
            iterator.next(),
            this.timeoutMs,
            `${provider.providerName}/${provider.modelName} stream chunk`,
          );
          if (next.done) break;
          yield next.value;
        }

        breaker.recordSuccess();
        return;
      } catch (err) {
        await iterator.return?.().catch(() => undefined);
        breaker.recordFailure(err);
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`${provider.providerName}/${provider.modelName}: ${msg}`);

        if (emittedFirstToken) {
          throw err;
        }

        if (i < candidates.length - 1) {
          this.logger?.(
            `Streaming failover triggered after ${provider.providerName}/${provider.modelName} failed before first token: ${msg}`,
          );
        }
      }
    }

    throw new Error(`All streaming LLM providers failed (${errors.join(' | ')})`);
  }
}

