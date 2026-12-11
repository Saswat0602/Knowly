import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@knowly/shared';
import { AuditService } from './audit.service';
import { AuditController } from './audit.controller';
import { ROLES_KEY } from '../auth/roles.decorator';
import type { PrismaService } from '../prisma/prisma.service';

describe('AuditService & AuditController', () => {
  it('record writes immutable log asynchronously without throwing if database rejects', async () => {
    const createdPayloads: Array<Record<string, unknown>> = [];
    const mockPrisma = {
      auditLog: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          createdPayloads.push(data);
          return data;
        },
      },
    } as unknown as PrismaService;

    const service = new AuditService(mockPrisma);
    service.record({
      organizationId: 'org-1',
      userId: 'user-1',
      actorType: 'user',
      action: 'document.upload',
      resourceType: 'document',
      resourceId: 'doc-9',
      requestId: 'req-abc-123',
      metadata: { title: 'Spec.pdf' },
    });

    await new Promise((r) => setTimeout(r, 10));
    assert.equal(createdPayloads.length, 1);
    assert.equal(createdPayloads[0]?.action, 'document.upload');
    assert.equal(createdPayloads[0]?.requestId, 'req-abc-123');
    assert.equal(createdPayloads[0]?.organizationId, 'org-1');

    // Resilience check: failing Prisma write does not throw synchronously
    const failingPrisma = {
      auditLog: {
        create: async () => {
          throw new Error('transient DB write error');
        },
      },
    } as unknown as PrismaService;
    const resilient = new AuditService(failingPrisma);
    assert.doesNotThrow(() =>
      resilient.record({
        organizationId: 'org-1',
        action: 'auth.login',
        resourceType: 'user',
      }),
    );
  });

  it('listLogs scopes by organizationId and requires OWNER/ADMIN role on AuditController', async () => {
    let capturedWhere: Record<string, unknown> | undefined;
    const mockPrisma = {
      auditLog: {
        findMany: async ({ where }: { where: Record<string, unknown> }) => {
          capturedWhere = where;
          return [
            {
              id: 'aud-1',
              organizationId: 'org-1',
              userId: 'user-1',
              actorType: 'user',
              action: 'vault.upsert',
              resourceType: 'vault',
              resourceId: null,
              requestId: 'req-1',
              metadata: { provider: 'openai' },
              createdAt: new Date('2026-12-11T10:00:00Z'),
            },
          ];
        },
        count: async () => 1,
      },
    } as unknown as PrismaService;

    const service = new AuditService(mockPrisma);
    const page = await service.listLogs('org-1', { page: 1, limit: 10 });

    assert.equal(capturedWhere?.organizationId, 'org-1');
    assert.equal(page.total, 1);
    assert.equal(page.items[0]?.action, 'vault.upsert');

    const reflector = new Reflector();
    const roles = reflector.get<UserRole[]>(ROLES_KEY, AuditController.prototype.list);
    assert.deepEqual(roles, [UserRole.OWNER, UserRole.ADMIN]);
  });
});

