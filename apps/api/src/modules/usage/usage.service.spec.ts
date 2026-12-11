import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { UsageService } from './usage.service';
import type { PrismaService } from '../prisma/prisma.service';

describe('UsageService', () => {
  it('getTimeseries maps daily buckets, per-model breakdown, and stage latency percentiles', async () => {
    let callIdx = 0;
    const mockPrisma = {
      $queryRaw: async () => {
        callIdx += 1;
        if (callIdx === 1) {
          return [
            {
              bucket_date: new Date('2026-12-10T00:00:00Z'),
              messages: 4n,
              prompt_tokens: 1200n,
              completion_tokens: 300n,
              total_tokens: 1500n,
              estimated_cost: 0.0021,
            },
          ];
        }
        if (callIdx === 2) {
          return [
            {
              model_used: 'groq/llama-3.3-70b-versatile',
              messages: 4n,
              total_tokens: 1500n,
              estimated_cost: 0.0021,
              avg_latency_ms: 420.4,
            },
          ];
        }
        return [
          {
            rw_p50: 18.2,
            rw_p95: 42.9,
            ret_p50: 35.4,
            ret_p95: 89.7,
            rr_p50: 21.1,
            rr_p95: 65.8,
            tot_p50: 390.0,
            tot_p95: 810.2,
          },
        ];
      },
    } as unknown as PrismaService;

    const service = new UsageService(mockPrisma);
    const result = await service.getTimeseries('org-1', 30);

    assert.equal(result.daily.length, 1);
    assert.equal(result.daily[0]?.date, '2026-12-10');
    assert.equal(result.daily[0]?.totalTokens, 1500);
    assert.equal(result.byModel[0]?.modelUsed, 'groq/llama-3.3-70b-versatile');
    assert.equal(result.byModel[0]?.avgLatencyMs, 420);
    assert.equal(result.percentiles.retrieval.p50Ms, 35);
    assert.equal(result.percentiles.retrieval.p95Ms, 90);
    assert.equal(result.percentiles.totalLatency.p95Ms, 810);
  });
});

