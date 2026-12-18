import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { ConnectorType, type ConnectorSyncJobData } from '@knowly/shared';
import { ConnectorsService } from './connectors.service';
import type { PrismaService } from '../prisma/prisma.service';

describe('ConnectorsService', () => {
  function createService() {
    const mockPrisma = {
      knowledgeBase: { findFirst: async () => ({ id: 'kb-1' }) },
      dataConnector: {
        create: async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'conn-1',
          ...data,
          lastError: null,
          lastSyncAt: null,
          createdAt: new Date('2026-12-11T10:00:00Z'),
        }),
      },
    } as unknown as PrismaService;

    const mockQueue = {
      add: async () => undefined,
      upsertJobScheduler: async () => undefined,
    } as unknown as Queue<ConnectorSyncJobData>;

    return new ConnectorsService(mockPrisma, mockQueue);
  }

  it('validates NOTION and GOOGLE_DRIVE configs cleanly before queueing sync', async () => {
    const service = createService();

    await assert.rejects(
      () =>
        service.create({
          knowledgeBaseId: 'kb-1',
          organizationId: 'org-1',
          name: 'Broken Notion',
          type: ConnectorType.NOTION,
          config: { apiToken: 'short' },
        }),
      (err: unknown) => err instanceof BadRequestException,
    );

    const createdNotion = await service.create({
      knowledgeBaseId: 'kb-1',
      organizationId: 'org-1',
      name: 'Engineering Notion',
      type: ConnectorType.NOTION,
      config: { apiToken: 'ntn_valid_secret_token_1234', databaseId: 'db-abc' },
    });
    assert.equal(createdNotion.type, ConnectorType.NOTION);

    await assert.rejects(
      () =>
        service.create({
          knowledgeBaseId: 'kb-1',
          organizationId: 'org-1',
          name: 'Broken Drive',
          type: ConnectorType.GOOGLE_DRIVE,
          config: { accessToken: 'ya29.valid_token_abc' },
        }),
      (err: unknown) => err instanceof BadRequestException,
    );

    const createdDrive = await service.create({
      knowledgeBaseId: 'kb-1',
      organizationId: 'org-1',
      name: 'Company Drive Folder',
      type: ConnectorType.GOOGLE_DRIVE,
      config: { accessToken: 'ya29.valid_token_abc', folderId: 'folder-99' },
    });
    assert.equal(createdDrive.type, ConnectorType.GOOGLE_DRIVE);
  });

  it('validates GITHUB contentMode, includePaths, and maxFiles cleanly', async () => {
    const service = createService();

    await assert.rejects(
      () =>
        service.create({
          knowledgeBaseId: 'kb-1',
          organizationId: 'org-1',
          name: 'Invalid GitHub Mode',
          type: ConnectorType.GITHUB,
          config: { repo: 'vercel/next.js', contentMode: 'binaries' },
        }),
      (err: unknown) => err instanceof BadRequestException,
    );

    await assert.rejects(
      () =>
        service.create({
          knowledgeBaseId: 'kb-1',
          organizationId: 'org-1',
          name: 'Traversal IncludePath',
          type: ConnectorType.GITHUB,
          config: { repo: 'vercel/next.js', includePaths: ['../secrets'] },
        }),
      (err: unknown) => err instanceof BadRequestException,
    );

    const createdGithub = await service.create({
      knowledgeBaseId: 'kb-1',
      organizationId: 'org-1',
      name: 'Knowly Source Repo',
      type: ConnectorType.GITHUB,
      config: {
        repo: 'knowly/core',
        contentMode: 'all',
        includePaths: ['src/', 'packages/'],
        maxFiles: 60,
      },
    });
    assert.equal(createdGithub.type, ConnectorType.GITHUB);
  });

  it('rejects private/metadata WEB_URL connectors with NestJS BadRequestException via @knowly/shared/security', async () => {
    const service = createService();

    await assert.rejects(
      () =>
        service.create({
          knowledgeBaseId: 'kb-1',
          organizationId: 'org-1',
          name: 'Metadata SSRF Attempt',
          type: ConnectorType.WEB_URL,
          config: { url: 'http://169.254.169.254/latest/meta-data/' },
        }),
      BadRequestException,
    );

    await assert.rejects(
      () =>
        service.create({
          knowledgeBaseId: 'kb-1',
          organizationId: 'org-1',
          name: 'Internal Network SSRF Attempt',
          type: ConnectorType.SITEMAP,
          config: { url: 'http://10.0.0.5/sitemap.xml' },
        }),
      BadRequestException,
    );
  });
});

