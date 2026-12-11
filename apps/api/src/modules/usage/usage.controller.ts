import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { WorkspaceAuthGuard, Workspace, WorkspaceContext } from '../auth/auth.guard';
import { UsageService } from './usage.service';

/**
 * Exposes token consumption and cost aggregates per organization / knowledge base.
 */
@ApiTags('Usage')
@ApiBearerAuth()
@UseGuards(WorkspaceAuthGuard)
@Controller('usage')
export class UsageController {
  constructor(private readonly usage: UsageService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Aggregate token and cost usage for the workspace' })
  @ApiQuery({ name: 'knowledgeBaseId', required: false, description: 'Filter by knowledge base' })
  @ApiQuery({ name: 'days', required: false, description: 'Rolling window in days (default 30)' })
  async summary(
    @Workspace() workspace: WorkspaceContext,
    @Query('knowledgeBaseId') knowledgeBaseId?: string,
    @Query('days') daysStr?: string,
  ) {
    const days = daysStr ? Math.min(Number(daysStr) || 30, 90) : 30;
    return this.usage.getSummary(workspace.organizationId, days, knowledgeBaseId);
  }

  @Get('timeseries')
  @ApiOperation({ summary: 'Daily token/cost buckets, model breakdowns, and p50/p95 stage latencies' })
  @ApiQuery({ name: 'knowledgeBaseId', required: false, description: 'Filter by knowledge base' })
  @ApiQuery({ name: 'days', required: false, description: 'Rolling window in days (default 30)' })
  async timeseries(
    @Workspace() workspace: WorkspaceContext,
    @Query('knowledgeBaseId') knowledgeBaseId?: string,
    @Query('days') daysStr?: string,
  ) {
    const days = daysStr ? Math.min(Number(daysStr) || 30, 90) : 30;
    return this.usage.getTimeseries(workspace.organizationId, days, knowledgeBaseId);
  }
}

