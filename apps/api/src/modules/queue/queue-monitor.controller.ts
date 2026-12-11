import { Controller, Get, Optional, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { InjectQueue } from '@nestjs/bullmq';
import type { Job, Queue } from 'bullmq';
import type { Request } from 'express';
import { QueueName, UserRole } from '@knowly/shared';
import { Workspace, WorkspaceAuthGuard, WorkspaceContext } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AuditService } from '../audit/audit.service';

export interface FailedJobSummary {
  id: string;
  name: string;
  attemptsMade: number;
  failedReason?: string;
  stacktrace?: string[];
  data: {
    documentId?: string;
    connectorId?: string;
    knowledgeBaseId?: string;
    organizationId?: string;
  };
  timestamp?: number;
}

export interface QueueStatusSummary {
  queue: string;
  counts: {
    waiting: number;
    active: number;
    completed: number;
    failed: number;
    delayed: number;
  };
  failedJobs: FailedJobSummary[];
}

function belongsToOrg(job: Job, organizationId: string): boolean {
  const data = job.data as { organizationId?: string } | undefined;
  return !data?.organizationId || data.organizationId === organizationId;
}

@ApiTags('Queues')
@ApiBearerAuth()
@UseGuards(WorkspaceAuthGuard, RolesGuard)
@Controller('queues')
export class QueueMonitorController {
  constructor(
    @InjectQueue(QueueName.DOCUMENT_INGESTION)
    private readonly ingestionQueue: Queue,
    @InjectQueue(QueueName.CONNECTOR_SYNC)
    private readonly connectorQueue: Queue,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  private targetQueues(filter?: string): Array<{ name: string; queue: Queue }> {
    const all = [
      { name: QueueName.DOCUMENT_INGESTION, queue: this.ingestionQueue },
      { name: QueueName.CONNECTOR_SYNC, queue: this.connectorQueue },
    ];
    if (!filter) return all;
    return all.filter((entry) => entry.name === filter);
  }

  private async inspectQueue(
    name: string,
    queue: Queue,
    organizationId: string,
  ): Promise<QueueStatusSummary> {
    const [counts, rawFailed] = await Promise.all([
      queue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed'),
      queue.getFailed(0, 24),
    ]);

    const failedJobs: FailedJobSummary[] = rawFailed
      .filter((job) => belongsToOrg(job, organizationId))
      .map((job) => {
        const data = (job.data as Record<string, unknown> | undefined) ?? {};
        return {
          id: String(job.id ?? ''),
          name: job.name,
          attemptsMade: job.attemptsMade ?? 0,
          failedReason: job.failedReason,
          stacktrace: Array.isArray(job.stacktrace) ? job.stacktrace.slice(0, 2) : undefined,
          data: {
            documentId: typeof data.documentId === 'string' ? data.documentId : undefined,
            connectorId: typeof data.connectorId === 'string' ? data.connectorId : undefined,
            knowledgeBaseId:
              typeof data.knowledgeBaseId === 'string' ? data.knowledgeBaseId : undefined,
            organizationId:
              typeof data.organizationId === 'string' ? data.organizationId : undefined,
          },
          timestamp: job.timestamp,
        };
      });

    return {
      queue: name,
      counts: {
        waiting: counts.waiting ?? 0,
        active: counts.active ?? 0,
        completed: counts.completed ?? 0,
        failed: failedJobs.length,
        delayed: counts.delayed ?? 0,
      },
      failedJobs,
    };
  }

  @Get('status')
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiOperation({
    summary: 'Inspect BullMQ queue counts & DLQ failed jobs (OWNER/ADMIN only)',
  })
  async getStatus(@Workspace() workspace: WorkspaceContext) {
    const queues = await Promise.all(
      this.targetQueues().map((entry) =>
        this.inspectQueue(entry.name, entry.queue, workspace.organizationId),
      ),
    );
    return { queues };
  }

  @Post('retry-failed')
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Retry failed jobs in BullMQ DLQ for the workspace (OWNER/ADMIN only)' })
  @ApiQuery({ name: 'queue', required: false, description: 'Optional specific queue name' })
  async retryFailed(
    @Workspace() workspace: WorkspaceContext,
    @Req() req: Request,
    @Query('queue') queueName?: string,
  ) {
    let retriedCount = 0;
    const processedQueues: string[] = [];

    for (const entry of this.targetQueues(queueName)) {
      processedQueues.push(entry.name);
      const failed = await entry.queue.getFailed(0, 99);
      for (const job of failed) {
        if (belongsToOrg(job, workspace.organizationId)) {
          await job.retry();
          retriedCount += 1;
        }
      }
    }

    this.auditService?.recordFromRequest(
      workspace,
      req,
      'queue.retry_failed',
      'queue',
      queueName || 'all',
      { retriedCount, queues: processedQueues },
    );

    return { retriedCount, queues: processedQueues };
  }
}

