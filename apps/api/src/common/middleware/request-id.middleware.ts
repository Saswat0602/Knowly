import { Injectable, NestMiddleware, Optional } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes, randomUUID } from 'node:crypto';
import { MetricsService } from '../../modules/metrics/metrics.service';

export interface RequestTraceContext {
  requestId: string;
  traceparent: string;
}

export const requestTraceStorage = new AsyncLocalStorage<RequestTraceContext>();

const W3C_TRACEPARENT_REGEX = /^[\da-f]{2}-[\da-f]{32}-[\da-f]{16}-[\da-f]{2}$/i;

function buildTraceparent(existingHeader: string | string[] | undefined): string {
  const candidate = Array.isArray(existingHeader) ? existingHeader[0] : existingHeader;
  if (candidate && W3C_TRACEPARENT_REGEX.test(candidate.trim())) {
    return candidate.trim().toLowerCase();
  }
  const traceId = randomBytes(16).toString('hex');
  const spanId = randomBytes(8).toString('hex');
  return `00-${traceId}-${spanId}-01`;
}

export function getTraceHeaders(): Record<string, string> {
  const ctx = requestTraceStorage.getStore();
  if (!ctx) return {};
  return {
    'x-request-id': ctx.requestId,
    traceparent: ctx.traceparent,
  };
}

/**
 * Attaches X-Request-Id and W3C traceparent headers to every inbound request,
 * records Prometheus HTTP duration metrics, and binds trace context into AsyncLocalStorage.
 */
@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  constructor(@Optional() private readonly metricsService?: MetricsService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const rawReqId = req.headers['x-request-id'];
    const requestId =
      typeof rawReqId === 'string' && rawReqId.trim() ? rawReqId.trim() : randomUUID();
    const traceparent = buildTraceparent(req.headers['traceparent']);

    req.headers['x-request-id'] = requestId;
    req.headers['traceparent'] = traceparent;
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('traceparent', traceparent);

    const startNs = process.hrtime.bigint();
    res.on('finish', () => {
      if (!this.metricsService) return;
      const durationSeconds = Number(process.hrtime.bigint() - startNs) / 1e9;
      const rawRoute = req.route?.path
        ? `${req.baseUrl || ''}${req.route.path}`
        : (req.originalUrl || req.url || '/').split('?')[0] || '/';
      this.metricsService.observeHttpRequest(req.method, rawRoute, res.statusCode, durationSeconds);
    });

    requestTraceStorage.run({ requestId, traceparent }, () => next());
  }
}
