import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import {
  ConnectorSyncJobData,
  ConnectorType,
  DataConnectorDTO,
  QueueName,
} from '@knowly/shared';
import { PrismaService } from '../prisma/prisma.service';
import { assertSafeExternalUrl, assertSafeExternalUrlWithDns } from '@knowly/shared/security';

@Injectable()
export class ConnectorsService {
  private readonly logger = new Logger(ConnectorsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(QueueName.CONNECTOR_SYNC)
    private readonly connectorQueue: Queue<ConnectorSyncJobData>,
  ) {}

  private mapToDTO(
    row: {
      id: string;
      knowledgeBaseId: string;
      name: string;
      type: string;
      config: unknown;
      syncCron: string | null;
      status: string;
      lastError: string | null;
      lastSyncAt: Date | null;
      createdAt: Date;
    },
    documentCount?: number,
  ): DataConnectorDTO {
    return {
      id: row.id,
      knowledgeBaseId: row.knowledgeBaseId,
      name: row.name,
      type: row.type as DataConnectorDTO['type'],
      config:
        row.config && typeof row.config === 'object'
          ? (row.config as Record<string, unknown>)
          : {},
      syncCron: row.syncCron ?? undefined,
      status: row.status,
      lastError: row.lastError ?? undefined,
      lastSyncAt: row.lastSyncAt?.toISOString(),
      documentCount,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private validateConfig(type: ConnectorType, config: Record<string, unknown>): void {
    if (type === ConnectorType.WEB_URL || type === ConnectorType.SITEMAP) {
      const url = typeof config.url === 'string' ? config.url : '';
      if (!url) {
        throw new BadRequestException(`${type} connector requires config.url`);
      }
      assertSafeExternalUrl(url, {
        createError: (msg) => new BadRequestException(msg),
      });
      return;
    }

    if (type === ConnectorType.GITHUB) {
      const repo = typeof config.repo === 'string' ? config.repo.trim() : '';
      if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repo)) {
        throw new BadRequestException('GITHUB connector requires config.repo in "owner/repo" format');
      }
      if (config.contentMode !== undefined) {
        if (config.contentMode !== 'docs' && config.contentMode !== 'code' && config.contentMode !== 'all') {
          throw new BadRequestException(
            'GITHUB connector config.contentMode must be "docs", "code", or "all"',
          );
        }
      }
      if (config.includePaths !== undefined) {
        if (
          !Array.isArray(config.includePaths) ||
          config.includePaths.some((p) => typeof p !== 'string' || p.includes('..'))
        ) {
          throw new BadRequestException(
            'GITHUB connector config.includePaths must be an array of safe relative path prefixes',
          );
        }
      }
      if (config.maxFiles !== undefined) {
        const maxFiles = Number(config.maxFiles);
        if (!Number.isInteger(maxFiles) || maxFiles < 1 || maxFiles > 100) {
          throw new BadRequestException('GITHUB connector config.maxFiles must be an integer between 1 and 100');
        }
      }
      if (config.githubToken !== undefined) {
        const token = typeof config.githubToken === 'string' ? config.githubToken.trim() : '';
        if (token.length < 10) {
          throw new BadRequestException('GITHUB connector config.githubToken must be a valid token');
        }
      }
      return;
    }

    if (type === ConnectorType.NOTION) {
      const apiToken = typeof config.apiToken === 'string' ? config.apiToken.trim() : '';
      const databaseId = typeof config.databaseId === 'string' ? config.databaseId.trim() : '';
      const pageIds = Array.isArray(config.pageIds)
        ? config.pageIds.filter((p) => typeof p === 'string' && p.trim().length > 0)
        : [];
      if (apiToken.length < 10) {
        throw new BadRequestException('NOTION connector requires a valid config.apiToken');
      }
      if (!databaseId && pageIds.length === 0) {
        throw new BadRequestException(
          'NOTION connector requires config.databaseId or non-empty config.pageIds',
        );
      }
      return;
    }

    if (type === ConnectorType.GOOGLE_DRIVE) {
      const accessToken = typeof config.accessToken === 'string' ? config.accessToken.trim() : '';
      const folderId = typeof config.folderId === 'string' ? config.folderId.trim() : '';
      if (accessToken.length < 10) {
        throw new BadRequestException('GOOGLE_DRIVE connector requires a valid config.accessToken');
      }
      if (!folderId) {
        throw new BadRequestException('GOOGLE_DRIVE connector requires config.folderId');
      }
    }
  }

  async list(knowledgeBaseId: string, organizationId: string): Promise<DataConnectorDTO[]> {
    const kb = await this.prisma.knowledgeBase.findFirst({
      where: { id: knowledgeBaseId, organizationId },
      select: { id: true },
    });
    if (!kb) {
      throw new NotFoundException(`Knowledge base ${knowledgeBaseId} not found`);
    }

    const rows = await this.prisma.dataConnector.findMany({
      where: { knowledgeBaseId, organizationId },
      include: { _count: { select: { documents: true } } },
      orderBy: { createdAt: 'desc' },
    });

    return rows.map((r) => this.mapToDTO(r, r._count.documents));
  }

  async create(params: {
    knowledgeBaseId: string;
    organizationId: string;
    name: string;
    type: ConnectorType;
    config: Record<string, unknown>;
    syncCron?: string;
  }): Promise<DataConnectorDTO> {
    const kb = await this.prisma.knowledgeBase.findFirst({
      where: { id: params.knowledgeBaseId, organizationId: params.organizationId },
      select: { id: true },
    });
    if (!kb) {
      throw new NotFoundException(`Knowledge base ${params.knowledgeBaseId} not found`);
    }

    this.validateConfig(params.type, params.config);
    if (
      (params.type === ConnectorType.WEB_URL || params.type === ConnectorType.SITEMAP) &&
      typeof params.config.url === 'string'
    ) {
      await assertSafeExternalUrlWithDns(params.config.url, {
        createError: (msg) => new BadRequestException(msg),
      });
    }

    const created = await this.prisma.dataConnector.create({
      data: {
        knowledgeBaseId: params.knowledgeBaseId,
        organizationId: params.organizationId,
        name: params.name.trim(),
        type: params.type,
        config: params.config as object,
        syncCron: params.syncCron?.trim() || null,
        status: 'QUEUED',
      },
    });

    const jobData: ConnectorSyncJobData = {
      connectorId: created.id,
      knowledgeBaseId: created.knowledgeBaseId,
      organizationId: created.organizationId,
    };

    if (created.syncCron) {
      await this.connectorQueue.upsertJobScheduler(
        `connector:${created.id}`,
        { pattern: created.syncCron },
        { name: 'sync-connector', data: jobData },
      );
    }

    await this.connectorQueue.add('sync-connector', jobData, {
      attempts: 2,
      backoff: { type: 'exponential', delay: 3000 },
      removeOnComplete: 50,
      removeOnFail: 100,
    });

    this.logger.log(`Created connector "${created.name}" (${created.type}) and queued sync`);
    return this.mapToDTO(created, 0);
  }

  async triggerSync(id: string, organizationId: string): Promise<DataConnectorDTO> {
    const existing = await this.prisma.dataConnector.findFirst({
      where: { id, organizationId },
      include: { _count: { select: { documents: true } } },
    });
    if (!existing) {
      throw new NotFoundException(`Connector ${id} not found`);
    }

    if (existing.type === ConnectorType.WEB_URL || existing.type === ConnectorType.SITEMAP) {
      const cfg =
        existing.config && typeof existing.config === 'object'
          ? (existing.config as Record<string, unknown>)
          : {};
      if (typeof cfg.url === 'string' && cfg.url.trim()) {
        await assertSafeExternalUrlWithDns(cfg.url, {
          createError: (msg) => new BadRequestException(msg),
        });
      }
    }

    const updated = await this.prisma.dataConnector.update({
      where: { id },
      data: { status: 'QUEUED', lastError: null },
      include: { _count: { select: { documents: true } } },
    });

    await this.connectorQueue.add(
      'sync-connector',
      {
        connectorId: existing.id,
        knowledgeBaseId: existing.knowledgeBaseId,
        organizationId: existing.organizationId,
      },
      { attempts: 2, removeOnComplete: 50, removeOnFail: 100 },
    );

    return this.mapToDTO(updated, updated._count.documents);
  }

  async delete(id: string, organizationId: string): Promise<{ success: boolean; id: string }> {
    const existing = await this.prisma.dataConnector.findFirst({
      where: { id, organizationId },
      select: { id: true, syncCron: true },
    });
    if (!existing) {
      throw new NotFoundException(`Connector ${id} not found`);
    }

    if (existing.syncCron) {
      await this.connectorQueue.removeJobScheduler(`connector:${id}`).catch(() => undefined);
    }
    await this.prisma.dataConnector.delete({ where: { id } });
    return { success: true, id };
  }
}

