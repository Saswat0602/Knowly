import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Reflector } from '@nestjs/core';
import type { Queue } from 'bullmq';
import type { Request } from 'express';
import { QueueName, UserRole } from '@knowly/shared';
import { ROLES_KEY } from '../auth/roles.decorator';
import { QueueMonitorController } from './queue-monitor.controller';
import type { WorkspaceContext } from '../auth/auth.guard';

describe('QueueMonitorController', () => {
  it('getStatus returns counts and filters failed jobs strictly to caller organization', async () => {
    const mockIngestionQueue = {
      getJobCounts: async () => ({
        waiting: 2,
        active: 1,
        completed: 14,
        failed: 2,
        delayed: 0,
      }),
      getFailed: async () => [
        {
          id: 'job-org1',
          name: 'process-document',
          attemptsMade: 3,
          failedReason: 'ECONNREFUSED 8001',
          stacktrace: ['Error: ECONNREFUSED'],
          data: { documentId: 'doc-1', knowledgeBaseId: 'kb-1', organizationId: 'org-1' },
          timestamp: 1700000000,
        },
        {
          id: 'job-org2',
          name: 'process-document',
          attemptsMade: 3,
          failedReason: 'Secret error',
          stacktrace: ['Error: Secret'],
          data: { documentId: 'doc-2', knowledgeBaseId: 'kb-2', organizationId: 'org-2' },
          timestamp: 1700000001,
        },
      ],
    } as unknown as Queue;

    const mockConnectorQueue = {
      getJobCounts: async () => ({ waiting: 0, active: 0, completed: 3, failed: 0, delayed: 0 }),
      getFailed: async () => [],
    } as unknown as Queue;

    const controller = new QueueMonitorController(mockIngestionQueue, mockConnectorQueue);
    const workspace: WorkspaceContext = {
      organizationId: 'org-1',
      role: UserRole.ADMIN,
      isAuthenticated: true,
    };

    const res = await controller.getStatus(workspace);
    assert.equal(res.queues.length, 2);
    assert.equal(res.queues[0]?.queue, QueueName.DOCUMENT_INGESTION);
    assert.equal(res.queues[0]?.counts.failed, 1);
    assert.equal(res.queues[0]?.failedJobs[0]?.id, 'job-org1');
  });

  it('retryFailed requeues only matching org jobs and requires OWNER/ADMIN roles', async () => {
    const retriedIds: string[] = [];
    const mockIngestionQueue = {
      getJobCounts: async () => ({}),
      getFailed: async () => [
        {
          id: 'job-own',
          data: { organizationId: 'org-1' },
          retry: async () => {
            retriedIds.push('job-own');
          },
        },
        {
          id: 'job-other',
          data: { organizationId: 'org-99' },
          retry: async () => {
            retriedIds.push('job-other');
          },
        },
      ],
    } as unknown as Queue;

    const mockConnectorQueue = {
      getJobCounts: async () => ({}),
      getFailed: async () => [],
    } as unknown as Queue;

    const controller = new QueueMonitorController(mockIngestionQueue, mockConnectorQueue);
    const workspace: WorkspaceContext = {
      organizationId: 'org-1',
      role: UserRole.OWNER,
      isAuthenticated: true,
    };

    const outcome = await controller.retryFailed(workspace, {} as Request);
    assert.equal(outcome.retriedCount, 1);
    assert.deepEqual(retriedIds, ['job-own']);

    const reflector = new Reflector();
    assert.deepEqual(reflector.get(ROLES_KEY, QueueMonitorController.prototype.getStatus), [
      UserRole.OWNER,
      UserRole.ADMIN,
    ]);
    assert.deepEqual(reflector.get(ROLES_KEY, QueueMonitorController.prototype.retryFailed), [
      UserRole.OWNER,
      UserRole.ADMIN,
    ]);
  });
});

