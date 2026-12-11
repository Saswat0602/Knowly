import { Injectable } from '@nestjs/common';
import {
  collectDefaultMetrics,
  Counter,
  Histogram,
  Registry,
} from 'prom-client';

/**
 * Exposes Prometheus metrics across Knowly API HTTP latency, RAG cache hit ratios,
 * and LLM provider error rates.
 */
@Injectable()
export class MetricsService {
  private readonly registry = new Registry();
  private readonly httpDurationSeconds: Histogram<string>;
  private readonly ragCacheHitsTotal: Counter<string>;
  private readonly llmErrorsTotal: Counter<string>;

  constructor() {
    collectDefaultMetrics({ register: this.registry });

    this.httpDurationSeconds = new Histogram({
      name: 'http_request_duration_seconds',
      help: 'Duration of HTTP requests in seconds',
      labelNames: ['method', 'route', 'status'],
      buckets: [0.005, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
      registers: [this.registry],
    });

    this.ragCacheHitsTotal = new Counter({
      name: 'knowly_rag_cache_hits_total',
      help: 'Count of RAG query cache lookups partitioned by exact, semantic, or miss',
      labelNames: ['hit_type'],
      registers: [this.registry],
    });

    this.llmErrorsTotal = new Counter({
      name: 'knowly_llm_errors_total',
      help: 'Count of upstream LLM provider errors',
      labelNames: ['provider'],
      registers: [this.registry],
    });
  }

  observeHttpRequest(
    method: string,
    route: string,
    status: number,
    durationSeconds: number,
  ): void {
    this.httpDurationSeconds.observe(
      { method: method.toUpperCase(), route, status: String(status) },
      Math.max(0, durationSeconds),
    );
  }

  recordRagCacheHit(hitType: 'exact' | 'semantic' | 'miss'): void {
    this.ragCacheHitsTotal.inc({ hit_type: hitType });
  }

  recordLlmError(provider: string): void {
    this.llmErrorsTotal.inc({ provider: provider || 'unknown' });
  }

  getContentType(): string {
    return this.registry.contentType;
  }

  async getMetricsText(): Promise<string> {
    return this.registry.metrics();
  }
}

