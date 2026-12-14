import { Injectable } from '@nestjs/common';
import { CircuitBreakerSnapshot, globalCircuitBreakerRegistry } from '@knowly/ai-core';
import { PrismaService } from '../prisma/prisma.service';
import { HealthCheckResponse } from '@knowly/shared';

@Injectable()
export class HealthService {
  private readonly startTime = Date.now();

  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<HealthCheckResponse> {
    const isDbHealthy = await this.prisma.isHealthy();
    const uptimeSeconds = Math.floor((Date.now() - this.startTime) / 1000);

    return {
      status: isDbHealthy ? 'ok' : 'degraded',
      service: 'knowly-api',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      uptimeSeconds,
      details: {
        database: isDbHealthy ? 'connected' : 'disconnected (pending docker:up)',
        environment: process.env.NODE_ENV || 'development',
      },
    };
  }

  getCircuitBreakers(): { breakers: CircuitBreakerSnapshot[] } {
    return {
      breakers: globalCircuitBreakerRegistry.getSnapshots(),
    };
  }

  resetCircuitBreakers(name?: string): {
    reset: boolean;
    breakers: CircuitBreakerSnapshot[];
  } {
    if (name && name.trim().length > 0) {
      const reset = globalCircuitBreakerRegistry.reset(name.trim());
      return {
        reset,
        breakers: globalCircuitBreakerRegistry.getSnapshots(),
      };
    }

    globalCircuitBreakerRegistry.resetAll();
    return {
      reset: true,
      breakers: globalCircuitBreakerRegistry.getSnapshots(),
    };
  }
}

