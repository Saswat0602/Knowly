import { Injectable, NestMiddleware } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';

/**
 * Attaches a unique X-Request-Id header to every inbound request.
 * If the caller already supplies one it is preserved; otherwise a fresh UUID is generated.
 * The ID is forwarded in the response so clients can correlate logs.
 */
@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const existing = req.headers['x-request-id'];
    const requestId =
      typeof existing === 'string' && existing.trim() ? existing.trim() : randomUUID();

    req.headers['x-request-id'] = requestId;
    res.setHeader('X-Request-Id', requestId);

    next();
  }
}

