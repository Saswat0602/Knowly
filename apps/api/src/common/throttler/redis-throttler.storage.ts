import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import type { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface';
import Redis from 'ioredis';

/**
 * Redis-backed ThrottlerStorage using ioredis with automatic in-memory fallback
 * when Redis is unavailable.
 */
@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage, OnModuleDestroy {
  private readonly logger = new Logger(RedisThrottlerStorage.name);
  private readonly client: Redis | null;
  private readonly memoryFallback = new Map<string, { hits: number; expiresAt: number }>();

  constructor() {
    try {
      this.client = new Redis({
        host: process.env.REDIS_HOST || 'localhost',
        port: process.env.REDIS_PORT ? parseInt(process.env.REDIS_PORT, 10) : 6379,
        password: process.env.REDIS_PASSWORD || undefined,
        keyPrefix: 'knowly:throttle:',
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
      });
      this.client.on('error', (err) => {
        this.logger.warn(`Redis throttle error (using memory fallback): ${err.message}`);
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

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const namespacedKey = `${throttlerName}:${key}`;

    if (this.client) {
      try {
        if (this.client.status === 'wait') {
          await this.client.connect();
        }
        const totalHits = await this.client.incr(namespacedKey);
        if (totalHits === 1) {
          await this.client.pexpire(namespacedKey, ttl);
        }
        const pttl = await this.client.pttl(namespacedKey);
        const timeToExpire = Math.max(1, Math.ceil((pttl > 0 ? pttl : ttl) / 1000));
        const isBlocked = totalHits > limit;
        return {
          totalHits,
          timeToExpire,
          isBlocked,
          timeToBlockExpire: isBlocked ? Math.max(timeToExpire, Math.ceil(blockDuration / 1000)) : 0,
        };
      } catch {
        // Fall through to in-memory fallback
      }
    }

    return this.incrementInMemory(namespacedKey, ttl, limit, blockDuration);
  }

  private incrementInMemory(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
  ): ThrottlerStorageRecord {
    const now = Date.now();
    const existing = this.memoryFallback.get(key);
    if (!existing || existing.expiresAt <= now) {
      this.memoryFallback.set(key, { hits: 1, expiresAt: now + ttl });
      return {
        totalHits: 1,
        timeToExpire: Math.ceil(ttl / 1000),
        isBlocked: false,
        timeToBlockExpire: 0,
      };
    }

    existing.hits += 1;
    const remainingMs = Math.max(1000, existing.expiresAt - now);
    const timeToExpire = Math.ceil(remainingMs / 1000);
    const isBlocked = existing.hits > limit;
    return {
      totalHits: existing.hits,
      timeToExpire,
      isBlocked,
      timeToBlockExpire: isBlocked ? Math.max(timeToExpire, Math.ceil(blockDuration / 1000)) : 0,
    };
  }
}

