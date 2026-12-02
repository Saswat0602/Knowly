import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface UsageSummaryDTO {
  organizationId: string;
  knowledgeBaseId?: string;
  windowDays: number;
  totalMessages: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  avgLatencyMs: number;
  avgGroundednessScore: number;
}

/** Token cost per 1 M tokens — conservative estimates for display purposes */
const COST_PER_MILLION_TOKENS = 0.5; // \$0.50 / 1M tokens (blended average)

@Injectable()
export class UsageService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(
    organizationId: string,
    windowDays: number,
    knowledgeBaseId?: string,
  ): Promise<UsageSummaryDTO> {
    const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);

    // Aggregate across all conversations in the org, optionally filtered by KB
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
        COUNT(m.id)                          AS total_messages,
        COALESCE(SUM(m.prompt_tokens), 0)    AS prompt_tokens,
        COALESCE(SUM(m.completion_tokens), 0) AS completion_tokens,
        COALESCE(SUM(m.total_tokens), 0)     AS total_tokens,
        COALESCE(SUM(m.estimated_cost_usd), 0) AS estimated_cost,
        AVG(m.latency_ms)                    AS avg_latency_ms,
        AVG(m.groundedness_score)            AS avg_groundedness
      FROM chat_messages m
      INNER JOIN conversations c ON c.id = m.conversation_id
      WHERE c.organization_id = ${organizationId}
        ${knowledgeBaseId ? this.prisma.$raw`AND c.knowledge_base_id = ${knowledgeBaseId}` : this.prisma.$raw``}
        AND m.created_at >= ${since}
        AND m.role = 'assistant'
    `;

    const row = rows[0];
    const promptTokens = Number(row?.prompt_tokens ?? 0);
    const completionTokens = Number(row?.completion_tokens ?? 0);
    const totalTokens = Number(row?.total_tokens ?? 0);

    // Recompute cost from totals if individual rows lacked it (backwards compat)
    const computedCost =
      Number(row?.estimated_cost ?? 0) ||
      (totalTokens / 1_000_000) * COST_PER_MILLION_TOKENS;

    return {
      organizationId,
      knowledgeBaseId,
      windowDays,
      totalMessages: Number(row?.total_messages ?? 0),
      promptTokens,
      completionTokens,
      totalTokens,
      estimatedCostUsd: parseFloat(computedCost.toFixed(6)),
      avgLatencyMs: parseFloat((Number(row?.avg_latency_ms ?? 0) || 0).toFixed(0)),
      avgGroundednessScore: parseFloat((Number(row?.avg_groundedness ?? 0) || 0).toFixed(3)),
    };
  }
}

