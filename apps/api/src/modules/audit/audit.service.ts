import { Injectable, Logger } from '@nestjs/common';
import type { Request } from 'express';
import { Prisma } from '@knowly/database';
import type { AuditLogDTO, PaginatedResult } from '@knowly/shared';
import { PrismaService } from '../prisma/prisma.service';
import type { WorkspaceContext } from '../auth/auth.guard';

export interface RecordAuditParams {
  organizationId: string;
  userId?: string;
  actorType?: 'user' | 'api_key' | 'demo' | 'system';
  action: string;
  resourceType: string;
  resourceId?: string;
  requestId?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Persists immutable audit events for workspace compliance without blocking primary requests.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  record(params: RecordAuditParams): void {
    void this.prisma.auditLog
      .create({
        data: {
          organizationId: params.organizationId,
          userId: params.userId ?? null,
          actorType: params.actorType ?? 'user',
          action: params.action,
          resourceType: params.resourceType,
          resourceId: params.resourceId ?? null,
          requestId: params.requestId ?? null,
          metadata: (params.metadata ?? {}) as Prisma.InputJsonValue,
        },
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Failed to write AuditLog (${params.action}): ${msg}`);
      });
  }

  recordFromRequest(
    workspace: WorkspaceContext,
    req: Request | undefined,
    action: string,
    resourceType: string,
    resourceId?: string,
    metadata?: Record<string, unknown>,
  ): void {
    const rawReqId = req?.headers?.['x-request-id'];
    const requestId = typeof rawReqId === 'string' ? rawReqId : undefined;
    const actorType = workspace.apiKeyId
      ? 'api_key'
      : workspace.isAuthenticated
        ? 'user'
        : 'demo';

    this.record({
      organizationId: workspace.organizationId,
      userId: workspace.userId,
      actorType,
      action,
      resourceType,
      resourceId,
      requestId,
      metadata: workspace.apiKeyId ? { ...metadata, apiKeyId: workspace.apiKeyId } : metadata,
    });
  }

  async listLogs(
    organizationId: string,
    params?: { page?: number; limit?: number; action?: string; resourceType?: string },
  ): Promise<PaginatedResult<AuditLogDTO>> {
    const page = Math.max(1, params?.page ?? 1);
    const limit = Math.min(100, Math.max(1, params?.limit ?? 25));
    const where = {
      organizationId,
      ...(params?.action ? { action: params.action } : {}),
      ...(params?.resourceType ? { resourceType: params.resourceType } : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.id,
        organizationId: r.organizationId,
        userId: r.userId ?? undefined,
        actorType: r.actorType,
        action: r.action,
        resourceType: r.resourceType,
        resourceId: r.resourceId ?? undefined,
        requestId: r.requestId ?? undefined,
        metadata:
          r.metadata && typeof r.metadata === 'object'
            ? (r.metadata as Record<string, unknown>)
            : undefined,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }
}

