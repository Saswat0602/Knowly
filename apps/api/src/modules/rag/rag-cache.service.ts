import { Injectable, Logger, OnModuleDestroy, Optional } from '@nestjs/common';
import * as crypto from 'crypto';
import Redis from 'ioredis';
import {
  RagCitationDTO,
  RagExecutionMode,
  StageLatenciesDTO,
  TokenUsageDTO,
} from '@knowly/shared';
import { VectorStoreService } from './vector-store.service';
import { MetricsService } from '../metrics/metrics.service';

export interface CachedRagPayload {
  answer: string;
  citations: RagCitationDTO[];
  groundednessScore: number;
  modelUsed: string;
  executionMode: RagExecutionMode;
  tokensUsed?: TokenUsageDTO;
  estimatedCostUsd?: number;
  stageLatencies?: StageLatenciesDTO;
}

export interface CacheLookupParams {
  knowledgeBaseId: string;
  query: string;
  topK?: number;
  minScore?: number;
  enableHybrid?: boolean;
  enableReranking?: boolean;
  documentIds?: string[];
  callerRole?: string;
  modelUsed: string;
}

export interface CacheLookupResult {
  hitType: 'exact' | 'semantic';
  payload: CachedRagPayload;
}

interface SemanticCacheEntry {
  variantKey: string;
  embedding: number[];
  payload: CachedRagPayload;
}

const CACHE_TTL_SECONDS = 1800;
const SEMANTIC_THRESHOLD = 0.96;
const MAX_SEMANTIC_ENTRIES_PER_KB = 50;

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Two-tier Redis query cache (Tier 1 exact normalized hash, Tier 2 semantic cosine >= 0.96)
 * with zero-blocking per-Knowledge-Base invalidation.
 */
@Injectable()
export class RagCacheService implements OnModuleDestroy {
  private readonly logger = new Logger(RagCacheService.name);
  private readonly client: Redis | null;

  constructor(
    private readonly vectorStore: VectorStoreService,
    @Optional() private readonly metricsService?: MetricsService,
  ) {
    try {
      this.client = new Redis({
        host: process.env.REDIS_HOST || 'localhost',
        port: process.env.REDIS_PORT ? parseInt(process.env.REDIS_PORT, 10) : 6379,
        password: process.env.REDIS_PASSWORD || undefined,
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
      });
      this.client.on('error', (err) => {
        this.logger.warn(`Redis RAG cache warning: ${err.message}`);
      });
    } catch {
      this.client = null;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      await this.client.quit().catch(() => undefined);
    }
  }

  private async ensureConnected(): Promise<Redis | null> {
    if (!this.client) return null;
    try {
      if (this.client.status === 'wait') {
        await this.client.connect();
      }
      return this.client.status === 'ready' ? this.client : null;
    } catch {
      return null;
    }
  }

  private buildVariantKey(params: CacheLookupParams): string {
    const docs = params.documentIds?.length ? [...params.documentIds].sort().join(',') : 'all';
    return [
      params.topK ?? 5,
      params.minScore ?? 0,
      params.enableHybrid !== false ? '1' : '0',
      params.enableReranking !== false ? '1' : '0',
      docs,
      params.callerRole ?? 'ALL',
      params.modelUsed,
    ].join('|');
  }

  private buildExactKey(params: CacheLookupParams): string {
    const normalized = params.query.trim().toLowerCase().replace(/\s+/g, ' ');
    const digest = crypto
      .createHash('sha256')
      .update(`${this.buildVariantKey(params)}::${normalized}`)
      .digest('hex');
    return `knowly:rag:exact:${params.knowledgeBaseId}:${digest}`;
  }

  async get(params: CacheLookupParams): Promise<CacheLookupResult | null> {
    const redis = await this.ensureConnected();
    if (!redis) return null;

    try {
      const exactKey = this.buildExactKey(params);
      const rawExact = await redis.get(exactKey);
      if (rawExact) {
        this.metricsService?.recordRagCacheHit('exact');
        return { hitType: 'exact', payload: JSON.parse(rawExact) as CachedRagPayload };
      }

      const semKey = `knowly:rag:sem:${params.knowledgeBaseId}`;
      const rawEntries = await redis.lrange(semKey, 0, MAX_SEMANTIC_ENTRIES_PER_KB - 1);
      if (rawEntries.length === 0) {
        this.metricsService?.recordRagCacheHit('miss');
        return null;
      }

      const queryEmbedding = await this.vectorStore.embedText(params.query);
      if (!queryEmbedding || queryEmbedding.length === 0) {
        this.metricsService?.recordRagCacheHit('miss');
        return null;
      }

      const variantKey = this.buildVariantKey(params);
      let bestMatch: { score: number; payload: CachedRagPayload } | null = null;

      for (const raw of rawEntries) {
        try {
          const entry = JSON.parse(raw) as SemanticCacheEntry;
          if (entry.variantKey !== variantKey) continue;
          const score = cosineSimilarity(queryEmbedding, entry.embedding);
          if (score >= SEMANTIC_THRESHOLD && (!bestMatch || score > bestMatch.score)) {
            bestMatch = { score, payload: entry.payload };
          }
        } catch {
          // Ignore malformed entry
        }
      }

      if (bestMatch) {
        this.metricsService?.recordRagCacheHit('semantic');
        return { hitType: 'semantic', payload: bestMatch.payload };
      }
      this.metricsService?.recordRagCacheHit('miss');
      return null;
    } catch {
      return null;
    }
  }

  async set(params: CacheLookupParams, payload: CachedRagPayload): Promise<void> {
    const redis = await this.ensureConnected();
    if (!redis) return;

    try {
      const exactKey = this.buildExactKey(params);
      const keysSetKey = `knowly:rag:keys:${params.knowledgeBaseId}`;

      await redis
        .multi()
        .set(exactKey, JSON.stringify(payload), 'EX', CACHE_TTL_SECONDS)
        .sadd(keysSetKey, exactKey)
        .expire(keysSetKey, CACHE_TTL_SECONDS)
        .exec();

      const queryEmbedding = await this.vectorStore.embedText(params.query);
      if (queryEmbedding && queryEmbedding.length > 0) {
        const semKey = `knowly:rag:sem:${params.knowledgeBaseId}`;
        const entry: SemanticCacheEntry = {
          variantKey: this.buildVariantKey(params),
          embedding: queryEmbedding,
          payload,
        };
        await redis
          .multi()
          .lpush(semKey, JSON.stringify(entry))
          .ltrim(semKey, 0, MAX_SEMANTIC_ENTRIES_PER_KB - 1)
          .expire(semKey, CACHE_TTL_SECONDS)
          .exec();
      }
    } catch {
      // Cache population is best-effort
    }
  }

  async invalidateKnowledgeBase(knowledgeBaseId: string): Promise<void> {
    const redis = await this.ensureConnected();
    if (!redis) return;

    try {
      const keysSetKey = `knowly:rag:keys:${knowledgeBaseId}`;
      const semKey = `knowly:rag:sem:${knowledgeBaseId}`;
      const exactKeys = await redis.smembers(keysSetKey);
      const toDelete = [semKey, keysSetKey, ...exactKeys];
      if (toDelete.length > 0) {
        await redis.del(...toDelete);
      }
    } catch {
      // Cache invalidation is best-effort
    }
  }
}

