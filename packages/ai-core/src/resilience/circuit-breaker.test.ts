import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import {
  ChatCompletionOptions,
  ChatCompletionResult,
  ChatMessage,
  ILLMProvider,
} from '../interfaces/llm.interface.js';
import { ResilientLLMProvider } from '../providers/resilient-provider.js';
import {
  CircuitBreaker,
  CircuitBreakerOpenError,
  CircuitBreakerRegistry,
  RateLimiter,
  TimeoutError,
  withRetry,
  withTimeout,
} from './circuit-breaker.js';

function createStubProvider(overrides: Partial<ILLMProvider> & { providerName: string; modelName: string }): ILLMProvider {
  return {
    providerName: overrides.providerName,
    modelName: overrides.modelName,
    chatCompletion:
      overrides.chatCompletion ??
      (async (_messages: ChatMessage[], _options?: ChatCompletionOptions): Promise<ChatCompletionResult> => ({
        content: `ok from ${overrides.providerName}`,
        usage: { promptTokens: 5, completionTokens: 5, totalTokens: 10 },
        finishReason: 'stop',
      })),
    streamChatCompletion:
      overrides.streamChatCompletion ??
      (async function* (): AsyncIterable<string> {
        yield `chunk-1-${overrides.providerName} `;
        yield `chunk-2-${overrides.providerName}`;
      }),
    structuredOutput:
      overrides.structuredOutput ??
      (async <T>(_messages: ChatMessage[], schema: z.ZodSchema<T>): Promise<T> =>
        schema.parse({ ok: true })),
  };
}

test('withTimeout resolves fast promises and rejects slow ones with TimeoutError', async () => {
  const fast = await withTimeout(Promise.resolve(42), 500, 'fast-op');
  assert.equal(fast, 42);

  await assert.rejects(
    () => withTimeout(new Promise((resolve) => setTimeout(() => resolve('late'), 200)), 15, 'slow-op'),
    (err: unknown) => err instanceof TimeoutError && err.timeoutMs === 15,
  );
});

test('withRetry retries transient failures and aborts immediately on non-retryable 401', async () => {
  let transientAttempts = 0;
  const recovered = await withRetry(
    async () => {
      transientAttempts += 1;
      if (transientAttempts < 3) {
        const err = new Error('upstream 503 overloaded') as Error & { status: number };
        err.status = 503;
        throw err;
      }
      return 'recovered';
    },
    { maxAttempts: 4, initialDelayMs: 2, maxDelayMs: 10, jitterFactor: 0 },
  );
  assert.equal(recovered, 'recovered');
  assert.equal(transientAttempts, 3);

  let authAttempts = 0;
  await assert.rejects(
    () =>
      withRetry(
        async () => {
          authAttempts += 1;
          const err = new Error('invalid api key') as Error & { status: number };
          err.status = 401;
          throw err;
        },
        { maxAttempts: 3, initialDelayMs: 2, maxDelayMs: 10 },
      ),
    /invalid api key/,
  );
  assert.equal(authAttempts, 1);
});

test('CircuitBreaker transitions CLOSED -> OPEN -> HALF_OPEN -> CLOSED', async () => {
  const breaker = new CircuitBreaker({
    name: 'test-breaker',
    failureThreshold: 2,
    resetTimeoutMs: 120,
    halfOpenMaxSuccesses: 2,
  });

  assert.equal(breaker.getState(), 'CLOSED');

  await assert.rejects(() => breaker.execute(async () => { throw new Error('err-1'); }));
  assert.equal(breaker.getState(), 'CLOSED');

  await assert.rejects(() => breaker.execute(async () => { throw new Error('err-2'); }));
  assert.equal(breaker.getState(), 'OPEN');

  await assert.rejects(
    () => breaker.execute(async () => 'should-not-run'),
    (err: unknown) => err instanceof CircuitBreakerOpenError,
  );

  await new Promise((resolve) => setTimeout(resolve, 140));
  assert.equal(breaker.getState(), 'HALF_OPEN');

  assert.equal(await breaker.execute(async () => 'probe-1'), 'probe-1');
  assert.equal(breaker.getState(), 'HALF_OPEN');

  assert.equal(await breaker.execute(async () => 'probe-2'), 'probe-2');
  assert.equal(breaker.getState(), 'CLOSED');
});

test('CircuitBreakerRegistry exposes snapshots and supports reset', async () => {
  const registry = new CircuitBreakerRegistry();
  const breaker = registry.getOrCreate('openai:gpt-4o-mini', { failureThreshold: 1 });
  await assert.rejects(() => breaker.execute(async () => { throw new Error('boom'); }));

  const snapshots = registry.getSnapshots();
  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0]?.state, 'OPEN');

  assert.equal(registry.reset('openai:gpt-4o-mini'), true);
  assert.equal(registry.getSnapshots()[0]?.state, 'CLOSED');
});

test('RateLimiter enforces sliding window capacity', () => {
  const limiter = new RateLimiter({ maxRequests: 2, windowMs: 1000 });
  assert.equal(limiter.tryAcquire(), true);
  assert.equal(limiter.tryAcquire(), true);
  assert.equal(limiter.tryAcquire(), false);
});

test('ResilientLLMProvider fails over cleanly for chatCompletion, structuredOutput, and pre-first-token stream', async () => {
  const registry = new CircuitBreakerRegistry();
  const failingPrimary = createStubProvider({
    providerName: 'primary',
    modelName: 'm1',
    chatCompletion: async () => {
      throw new Error('503 service unavailable');
    },
    structuredOutput: async () => {
      throw new Error('timeout');
    },
    streamChatCompletion: async function* () {
      throw new Error('ECONNRESET before first token');
    },
  });
  const healthyFallback = createStubProvider({
    providerName: 'fallback',
    modelName: 'm2',
  });

  const resilient = new ResilientLLMProvider({
    primary: failingPrimary,
    fallbacks: [healthyFallback],
    registry,
    timeoutMs: 1000,
    retryOptions: { maxAttempts: 1, initialDelayMs: 1 },
    breakerOptions: { failureThreshold: 2, resetTimeoutMs: 5000 },
  });

  const chatRes = await resilient.chatCompletion([{ role: 'user', content: 'hi' }]);
  assert.equal(chatRes.content, 'ok from fallback');
  assert.equal(resilient.providerName, 'fallback');

  const structRes = await resilient.structuredOutput(
    [{ role: 'user', content: 'hi' }],
    z.object({ ok: z.boolean() }),
  );
  assert.equal(structRes.ok, true);

  let streamed = '';
  for await (const chunk of resilient.streamChatCompletion([{ role: 'user', content: 'hi' }])) {
    streamed += chunk;
  }
  assert.equal(streamed, 'chunk-1-fallback chunk-2-fallback');
});

test('ResilientLLMProvider does not fail over mid-stream after yielding first token', async () => {
  const registry = new CircuitBreakerRegistry();
  const midStreamFailurePrimary = createStubProvider({
    providerName: 'primary-mid',
    modelName: 'm1',
    streamChatCompletion: async function* () {
      yield 'partial ';
      throw new Error('socket closed mid-stream');
    },
  });
  const healthyFallback = createStubProvider({
    providerName: 'fallback-mid',
    modelName: 'm2',
  });

  const resilient = new ResilientLLMProvider({
    primary: midStreamFailurePrimary,
    fallbacks: [healthyFallback],
    registry,
    timeoutMs: 1000,
  });

  const chunks: string[] = [];
  await assert.rejects(async () => {
    for await (const chunk of resilient.streamChatCompletion([{ role: 'user', content: 'hi' }])) {
      chunks.push(chunk);
    }
  }, /socket closed mid-stream/);
  assert.deepEqual(chunks, ['partial ']);
});
