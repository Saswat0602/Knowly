import { Injectable } from '@nestjs/common';
import { Prisma } from '@knowly/database';
import type {
  LatencyPercentilePairDTO,
  UsageDailyBucketDTO,
  UsageModelBreakdownDTO,
  UsageSummaryDTO,
  UsageTimeseriesDTO,
} from '@knowly/shared';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Estimates USD cost for a request from prompt and completion token counts.
 * Uses conservative blended pricing per 1M tokens when provider-specific pricing is not matched.
 */
export function estimateTokenCostUsd(
  promptTokens: number,
  completionTokens: number,
  modelUsed?: string,
): number {
  if (modelUsed?.includes('mock')) {
    return 0;
  }

  let inputPerMillion = 0.25;
  let outputPerMillion = 1.0;

  const lower = (modelUsed ?? '').toLowerCase();
  if (lower.includes('claude-3-5-sonnet') || lower.includes('claude-3-7-sonnet') || lower.includes('claude-sonnet-4')) {
    inputPerMillion = 3.0;
    outputPerMillion = 15.0;
  } else if (lower.includes('gpt-4o-mini') || lower.includes('haiku') || lower.includes('flash')) {
    inputPerMillion = 0.15;
    outputPerMillion = 0.6;
  } else if (lower.includes('gpt-4o')) {
    inputPerMillion = 2.5;
    outputPerMillion = 10.0;
  } else if (lower.includes('llama-3.3-70b')) {
    inputPerMillion = 0.59;
    outputPerMillion = 0.79;
  }

  const cost =
    (Math.max(0, promptTokens) / 1_000_000) * inputPerMillion +
    (Math.max(0, completionTokens) / 1_000_000) * outputPerMillion;

  return Number(cost.toFixed(6));
}

@Injectable()
export class UsageService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(
    organizationId: string,
    windowDays: number,
    knowledgeBaseId?: string,
  ): Promise<UsageSummaryDTO> {
    const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);
    const kbFilter = knowledgeBaseId
      ? Prisma.sql`AND c.knowledge_base_id = ${knowledgeBaseId}`
      : Prisma.empty;

    const rows = await this.prisma.$queryRaw<
      Array<{
        total_messages: bigint;
        prompt_tokens: bigint;
        completion_tokens: bigint;
        total_tokens: bigint;
        estimated_cost: number | null;
        avg_latency_ms: number | null;
        avg_groundedness: number | null;
      }>
    >`
      SELECT
        COUNT(m.id)                            AS total_messages,
        COALESCE(SUM(m.prompt_tokens), 0)      AS prompt_tokens,
        COALESCE(SUM(m.completion_tokens), 0)  AS completion_tokens,
        COALESCE(SUM(m.total_tokens), 0)       AS total_tokens,
        COALESCE(SUM(m.estimated_cost_usd), 0) AS estimated_cost,
        AVG(m.latency_ms)                      AS avg_latency_ms,
        AVG(m.groundedness_score)              AS avg_groundedness
      FROM chat_messages m
      INNER JOIN conversations c ON c.id = m.conversation_id
      WHERE c.organization_id = ${organizationId}
        ${kbFilter}
        AND m.created_at >= ${since}
        AND m.role = 'assistant'
    `;

    const row = rows[0];
    const promptTokens = Number(row?.prompt_tokens ?? 0);
    const completionTokens = Number(row?.completion_tokens ?? 0);
    const totalTokens = Number(row?.total_tokens ?? 0);
    const storedCost = Number(row?.estimated_cost ?? 0);

    return {
      organizationId,
      knowledgeBaseId,
      windowDays,
      totalMessages: Number(row?.total_messages ?? 0),
      promptTokens,
      completionTokens,
      totalTokens,
      estimatedCostUsd: Number(storedCost.toFixed(6)),
      avgLatencyMs: Math.round(Number(row?.avg_latency_ms ?? 0) || 0),
      avgGroundednessScore: Number((Number(row?.avg_groundedness ?? 0) || 0).toFixed(3)),
    };
  }

  async getTimeseries(
    organizationId: string,
    windowDays: number,
    knowledgeBaseId?: string,
  ): Promise<UsageTimeseriesDTO> {
    const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);
    const kbFilter = knowledgeBaseId
      ? Prisma.sql`AND c.knowledge_base_id = ${knowledgeBaseId}`
      : Prisma.empty;

    const [dailyRows, modelRows, pctRows] = await Promise.all([
      this.prisma.$queryRaw<
        Array<{
          bucket_date: Date | string;
          messages: bigint;
          prompt_tokens: bigint;
          completion_tokens: bigint;
          total_tokens: bigint;
          estimated_cost: number | null;
        }>
      >`
        SELECT
          DATE_TRUNC('day', m.created_at)::date     AS bucket_date,
          COUNT(m.id)                               AS messages,
          COALESCE(SUM(m.prompt_tokens), 0)         AS prompt_tokens,
          COALESCE(SUM(m.completion_tokens), 0)     AS completion_tokens,
          COALESCE(SUM(m.total_tokens), 0)          AS total_tokens,
          COALESCE(SUM(m.estimated_cost_usd), 0)    AS estimated_cost
        FROM chat_messages m
        INNER JOIN conversations c ON c.id = m.conversation_id
        WHERE c.organization_id = ${organizationId}
          ${kbFilter}
          AND m.created_at >= ${since}
          AND m.role = 'assistant'
        GROUP BY DATE_TRUNC('day', m.created_at)::date
        ORDER BY bucket_date ASC
      `,
      this.prisma.$queryRaw<
        Array<{
          model_used: string | null;
          messages: bigint;
          total_tokens: bigint;
          estimated_cost: number | null;
          avg_latency_ms: number | null;
        }>
      >`
        SELECT
          COALESCE(m.model_used, 'unknown')         AS model_used,
          COUNT(m.id)                               AS messages,
          COALESCE(SUM(m.total_tokens), 0)          AS total_tokens,
          COALESCE(SUM(m.estimated_cost_usd), 0)    AS estimated_cost,
          AVG(m.latency_ms)                         AS avg_latency_ms
        FROM chat_messages m
        INNER JOIN conversations c ON c.id = m.conversation_id
        WHERE c.organization_id = ${organizationId}
          ${kbFilter}
          AND m.created_at >= ${since}
          AND m.role = 'assistant'
        GROUP BY COALESCE(m.model_used, 'unknown')
        ORDER BY total_tokens DESC
      `,
      this.prisma.$queryRaw<
        Array<{
          rw_p50: number | null;
          rw_p95: number | null;
          ret_p50: number | null;
          ret_p95: number | null;
          rr_p50: number | null;
          rr_p95: number | null;
          tot_p50: number | null;
          tot_p95: number | null;
        }>
      >`
        SELECT
          PERCENTILE_CONT(0.5)  WITHIN GROUP (ORDER BY m.query_rewrite_ms) AS rw_p50,
          PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY m.query_rewrite_ms) AS rw_p95,
          PERCENTILE_CONT(0.5)  WITHIN GROUP (ORDER BY m.retrieval_ms)     AS ret_p50,
          PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY m.retrieval_ms)     AS ret_p95,
          PERCENTILE_CONT(0.5)  WITHIN GROUP (ORDER BY m.rerank_ms)        AS rr_p50,
          PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY m.rerank_ms)        AS rr_p95,
          PERCENTILE_CONT(0.5)  WITHIN GROUP (ORDER BY m.latency_ms)       AS tot_p50,
          PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY m.latency_ms)       AS tot_p95
        FROM chat_messages m
        INNER JOIN conversations c ON c.id = m.conversation_id
        WHERE c.organization_id = ${organizationId}
          ${kbFilter}
          AND m.created_at >= ${since}
          AND m.role = 'assistant'
      `,
    ]);

    const daily: UsageDailyBucketDTO[] = dailyRows.map((r) => ({
      date:
        r.bucket_date instanceof Date
          ? r.bucket_date.toISOString().slice(0, 10)
          : String(r.bucket_date).slice(0, 10),
      messages: Number(r.messages ?? 0),
      promptTokens: Number(r.prompt_tokens ?? 0),
      completionTokens: Number(r.completion_tokens ?? 0),
      totalTokens: Number(r.total_tokens ?? 0),
      estimatedCostUsd: Number(Number(r.estimated_cost ?? 0).toFixed(6)),
    }));

    const byModel: UsageModelBreakdownDTO[] = modelRows.map((r) => ({
      modelUsed: r.model_used || 'unknown',
      messages: Number(r.messages ?? 0),
      totalTokens: Number(r.total_tokens ?? 0),
      estimatedCostUsd: Number(Number(r.estimated_cost ?? 0).toFixed(6)),
      avgLatencyMs: Math.round(Number(r.avg_latency_ms ?? 0) || 0),
    }));

    const p = pctRows[0];
    const toPair = (p50: number | null | undefined, p95: number | null | undefined): LatencyPercentilePairDTO => ({
      p50Ms: Math.round(Number(p50 ?? 0) || 0),
      p95Ms: Math.round(Number(p95 ?? 0) || 0),
    });

    return {
      organizationId,
      knowledgeBaseId,
      windowDays,
      daily,
      byModel,
      percentiles: {
        queryRewrite: toPair(p?.rw_p50, p?.rw_p95),
        retrieval: toPair(p?.ret_p50, p?.ret_p95),
        rerank: toPair(p?.rr_p50, p?.rr_p95),
        totalLatency: toPair(p?.tot_p50, p?.tot_p95),
      },
    };
  }
}
