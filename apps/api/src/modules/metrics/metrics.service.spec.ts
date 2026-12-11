import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { NextFunction, Request, Response } from 'express';
import { MetricsService } from './metrics.service';
import {
  getTraceHeaders,
  RequestIdMiddleware,
} from '../../common/middleware/request-id.middleware';

describe('MetricsService & Traceparent Propagation', () => {
  it('renders valid Prometheus metrics with cache hits, LLM errors, and HTTP duration histograms', async () => {
    const metrics = new MetricsService();
    metrics.recordRagCacheHit('exact');
    metrics.recordRagCacheHit('miss');
    metrics.recordLlmError('openai');
    metrics.observeHttpRequest('POST', '/api/v1/rag/query', 200, 0.145);

    const text = await metrics.getMetricsText();
    assert.ok(text.includes('knowly_rag_cache_hits_total{hit_type="exact"} 1'));
    assert.ok(text.includes('knowly_rag_cache_hits_total{hit_type="miss"} 1'));
    assert.ok(text.includes('knowly_llm_errors_total{provider="openai"} 1'));
    assert.ok(text.includes('http_request_duration_seconds_count{method="POST",route="/api/v1/rag/query",status="200"} 1'));
  });

  it('propagates incoming x-request-id and W3C traceparent through AsyncLocalStorage', () => {
    const middleware = new RequestIdMiddleware();
    const traceparent = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
    const responseHeaders = new Map<string, string>();
    let insideHeaders: Record<string, string> = {};

    const req = {
      method: 'POST',
      originalUrl: '/api/v1/rag/query',
      headers: {
        'x-request-id': 'req-trace-99',
        traceparent,
      },
    } as unknown as Request;

    const res = {
      statusCode: 200,
      setHeader: (k: string, v: string) => {
        responseHeaders.set(k.toLowerCase(), v);
      },
      on: () => undefined,
    } as unknown as Response;

    middleware.use(req, res, (() => {
      insideHeaders = getTraceHeaders();
    }) as NextFunction);

    assert.equal(insideHeaders['x-request-id'], 'req-trace-99');
    assert.equal(insideHeaders.traceparent, traceparent);
    assert.equal(responseHeaders.get('x-request-id'), 'req-trace-99');
    assert.equal(responseHeaders.get('traceparent'), traceparent);
  });
});

