import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@knowly/shared';
import { Workspace, WorkspaceAuthGuard, WorkspaceContext } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AuditService } from './audit.service';

@ApiTags('Audit Logs')
@ApiBearerAuth()
@UseGuards(WorkspaceAuthGuard, RolesGuard)
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: 'List immutable workspace audit logs (OWNER/ADMIN only)' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'action', required: false })
  @ApiQuery({ name: 'resourceType', required: false })
  async list(
    @Workspace() workspace: WorkspaceContext,
    @Query('page') pageStr?: string,
    @Query('limit') limitStr?: string,
    @Query('action') action?: string,
    @Query('resourceType') resourceType?: string,
  ) {
    return this.auditService.listLogs(workspace.organizationId, {
      page: pageStr ? Number(pageStr) || 1 : 1,
      limit: limitStr ? Number(limitStr) || 25 : 25,
      action: action?.trim() || undefined,
      resourceType: resourceType?.trim() || undefined,
    });
  }
}

