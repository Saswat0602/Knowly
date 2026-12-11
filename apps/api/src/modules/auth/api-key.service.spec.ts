import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ApiKeyService } from './api-key.service';
import type { PrismaService } from '../prisma/prisma.service';

describe('ApiKeyService', () => {
  it('create generates kn_live_ key and stores SHA-256 hash only', async () => {
    let createdData: Record<string, unknown> | undefined;
    const mockPrisma = {
      apiKey: {
        create: async (args: { data: Record<string, unknown> }) => {
          createdData = args.data;
          return {
            id: 'key-1',
            name: args.data.name,
            keyPrefix: args.data.keyPrefix,
            scopes: args.data.scopes,
            lastUsedAt: null,
            expiresAt: null,
            revokedAt: null,
            createdAt: new Date(),
          };
        },
      },
    } as unknown as PrismaService;

    const service = new ApiKeyService(mockPrisma);
    const res = await service.create({ organizationId: 'org-1', name: 'Cursor Key' });

    assert.ok(res.rawKey.startsWith('kn_live_'));
    assert.equal(res.apiKey.keyPrefix, res.rawKey.slice(0, 14));
    assert.equal(createdData?.keyHash, ApiKeyService.hashRawKey(res.rawKey));
  });

  it('validateRawKey rejects revoked or expired keys', async () => {
    const mockPrisma = {
      apiKey: {
        findUnique: async () => ({
          id: 'key-1',
          organizationId: 'org-1',
          scopes: ['mcp:read'],
          revokedAt: new Date(),
          expiresAt: null,
        }),
        update: async () => ({}),
      },
    } as unknown as PrismaService;

    const service = new ApiKeyService(mockPrisma);
    const ctx = await service.validateRawKey('kn_live_testsecret');
    assert.equal(ctx, null);
  });
});

