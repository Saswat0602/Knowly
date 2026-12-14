/**
 * Error thrown when an asynchronous operation exceeds its configured timeout.
 */
export class TimeoutError extends Error {
  readonly timeoutMs: number;

  constructor(label: string, timeoutMs: number) {
    super(`${label} timed out after ${timeoutMs}ms`);
    this.name = 'TimeoutError';
    this.timeoutMs = timeoutMs;
  }
}

/**
 * Error thrown when a circuit breaker is OPEN and rejects new requests.
 */
export class CircuitBreakerOpenError extends Error {
  readonly breakerName: string;

  constructor(breakerName: string) {
    super(`Circuit breaker "${breakerName}" is OPEN; request rejected`);
    this.name = 'CircuitBreakerOpenError';
    this.breakerName = breakerName;
  }
}

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerOptions {
  name: string;
  failureThreshold?: number;
  resetTimeoutMs?: number;
  halfOpenMaxSuccesses?: number;
}

export interface CircuitBreakerSnapshot {
  name: string;
  state: CircuitState;
  failureCount: number;
  successCount: number;
  halfOpenSuccesses: number;
  totalCalls: number;
  totalFailures: number;
  lastFailureAt?: string;
  lastError?: string;
  openedAt?: string;
}

export interface RetryOptions {
  maxAttempts?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
  jitterFactor?: number;
  isRetryable?: (error: unknown) => boolean;
}

/**
 * Wraps a promise with a hard timeout, cleaning up its timer when settled.
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label = 'operation',
): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return promise;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new TimeoutError(label, timeoutMs));
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

const NON_RETRYABLE_STATUS_CODES = new Set([400, 401, 403, 404, 422]);
const RETRYABLE_MESSAGE_PATTERN =
  /timeout|timed out|econnreset|econnrefused|enotfound|etimedout|eai_again|fetch failed|rate limit|429|500|502|503|504|overloaded|temporarily unavailable/i;

function extractStatusCode(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const record = error as Record<string, unknown>;
  const candidate = record.status ?? record.statusCode;
  return typeof candidate === 'number' ? candidate : undefined;
}

/**
 * Determines whether a failed LLM or HTTP call is transient and safe to retry.
 */
export function defaultIsRetryableError(error: unknown): boolean {
  if (error instanceof CircuitBreakerOpenError) return false;
  if (error instanceof TimeoutError) return true;

  const status = extractStatusCode(error);
  if (status !== undefined) {
    if (NON_RETRYABLE_STATUS_CODES.has(status)) return false;
    return status === 408 || status === 429 || status >= 500;
  }

  const message = error instanceof Error ? error.message : String(error);
  return RETRYABLE_MESSAGE_PATTERN.test(message);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Executes an async function with bounded exponential backoff and jitter.
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);
  const initialDelayMs = Math.max(1, options.initialDelayMs ?? 250);
  const maxDelayMs = Math.max(initialDelayMs, options.maxDelayMs ?? 4000);
  const jitterFactor = Math.min(1, Math.max(0, options.jitterFactor ?? 0.2));
  const isRetryable = options.isRetryable ?? defaultIsRetryableError;

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts || !isRetryable(error)) {
        throw error;
      }

      const exponentialDelay = Math.min(maxDelayMs, initialDelayMs * 2 ** (attempt - 1));
      const jitterOffset = exponentialDelay * jitterFactor * (Math.random() * 2 - 1);
      const delayMs = Math.max(1, Math.round(exponentialDelay + jitterOffset));
      await sleep(delayMs);
    }
  }

  throw lastError;
}

/**
 * Stateful CLOSED -> OPEN -> HALF_OPEN circuit breaker for external providers.
 */
export class CircuitBreaker {
  readonly name: string;
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private readonly halfOpenMaxSuccesses: number;

  private state: CircuitState = 'CLOSED';
  private failureCount = 0;
  private successCount = 0;
  private halfOpenSuccesses = 0;
  private totalCalls = 0;
  private totalFailures = 0;
  private openedAtMs: number | undefined;
  private lastFailureAt: string | undefined;
  private lastError: string | undefined;

  constructor(options: CircuitBreakerOptions) {
    this.name = options.name;
    this.failureThreshold = Math.max(1, options.failureThreshold ?? 5);
    this.resetTimeoutMs = Math.max(100, options.resetTimeoutMs ?? 30_000);
    this.halfOpenMaxSuccesses = Math.max(1, options.halfOpenMaxSuccesses ?? 2);
  }

  private maybeTransitionToHalfOpen(): void {
    if (this.state !== 'OPEN' || this.openedAtMs === undefined) {
      return;
    }
    if (Date.now() - this.openedAtMs >= this.resetTimeoutMs) {
      this.state = 'HALF_OPEN';
      this.halfOpenSuccesses = 0;
    }
  }

  getState(): CircuitState {
    this.maybeTransitionToHalfOpen();
    return this.state;
  }

  canAttempt(): boolean {
    return this.getState() !== 'OPEN';
  }

  recordSuccess(): void {
    this.successCount += 1;
    if (this.state === 'HALF_OPEN') {
      this.halfOpenSuccesses += 1;
      if (this.halfOpenSuccesses >= this.halfOpenMaxSuccesses) {
        this.state = 'CLOSED';
        this.failureCount = 0;
        this.halfOpenSuccesses = 0;
        this.openedAtMs = undefined;
      }
      return;
    }

    this.failureCount = 0;
  }

  recordFailure(error?: unknown): void {
    this.totalFailures += 1;
    this.lastFailureAt = new Date().toISOString();
    this.lastError = error instanceof Error ? error.message : error ? String(error) : undefined;

    if (this.state === 'HALF_OPEN') {
      this.tripOpen();
      return;
    }

    this.failureCount += 1;
    if (this.failureCount >= this.failureThreshold) {
      this.tripOpen();
    }
  }

  private tripOpen(): void {
    this.state = 'OPEN';
    this.openedAtMs = Date.now();
    this.halfOpenSuccesses = 0;
  }

  reset(): void {
    this.state = 'CLOSED';
    this.failureCount = 0;
    this.halfOpenSuccesses = 0;
    this.openedAtMs = undefined;
    this.lastError = undefined;
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (!this.canAttempt()) {
      throw new CircuitBreakerOpenError(this.name);
    }

    this.totalCalls += 1;
    try {
      const result = await fn();
      this.recordSuccess();
      return result;
    } catch (error) {
      this.recordFailure(error);
      throw error;
    }
  }

  markAttemptStarted(): void {
    this.totalCalls += 1;
  }

  getSnapshot(): CircuitBreakerSnapshot {
    const currentState = this.getState();
    return {
      name: this.name,
      state: currentState,
      failureCount: this.failureCount,
      successCount: this.successCount,
      halfOpenSuccesses: this.halfOpenSuccesses,
      totalCalls: this.totalCalls,
      totalFailures: this.totalFailures,
      lastFailureAt: this.lastFailureAt,
      lastError: this.lastError,
      openedAt: this.openedAtMs ? new Date(this.openedAtMs).toISOString() : undefined,
    };
  }
}

/**
 * Shared registry of named circuit breakers for observability and operator resets.
 */
export class CircuitBreakerRegistry {
  private readonly breakers = new Map<string, CircuitBreaker>();

  getOrCreate(
    name: string,
    options: Partial<Omit<CircuitBreakerOptions, 'name'>> = {},
  ): CircuitBreaker {
    const existing = this.breakers.get(name);
    if (existing) return existing;

    const breaker = new CircuitBreaker({ name, ...options });
    this.breakers.set(name, breaker);
    return breaker;
  }

  getSnapshots(): CircuitBreakerSnapshot[] {
    return Array.from(this.breakers.values()).map((b) => b.getSnapshot());
  }

  reset(name: string): boolean {
    const breaker = this.breakers.get(name);
    if (!breaker) return false;
    breaker.reset();
    return true;
  }

  resetAll(): void {
    for (const breaker of this.breakers.values()) {
      breaker.reset();
    }
  }
}

export const globalCircuitBreakerRegistry = new CircuitBreakerRegistry();

/**
 * Sliding-window rate limiter for bounding outbound requests per provider/key.
 */
export class RateLimiter {
  private readonly timestamps: number[] = [];
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(options: { maxRequests: number; windowMs: number }) {
    this.maxRequests = Math.max(1, options.maxRequests);
    this.windowMs = Math.max(10, options.windowMs);
  }

  private prune(now: number): void {
    const cutoff = now - this.windowMs;
    while (this.timestamps.length > 0 && (this.timestamps[0] ?? 0) <= cutoff) {
      this.timestamps.shift();
    }
  }

  tryAcquire(): boolean {
    const now = Date.now();
    this.prune(now);
    if (this.timestamps.length >= this.maxRequests) {
      return false;
    }
    this.timestamps.push(now);
    return true;
  }

  async acquire(): Promise<void> {
    while (!this.tryAcquire()) {
      const oldest = this.timestamps[0] ?? Date.now();
      const waitMs = Math.max(5, oldest + this.windowMs - Date.now() + 2);
      await sleep(waitMs);
    }
  }
}

