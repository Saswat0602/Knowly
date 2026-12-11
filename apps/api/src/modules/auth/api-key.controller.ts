import {
  Body,
  Controller,
  Delete,
  Get,
  Optional,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsArray, IsInt, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';
import { UserRole } from '@knowly/shared';
import { Workspace, WorkspaceAuthGuard, WorkspaceContext } from './auth.guard';
import { Roles } from './roles.decorator';
import { RolesGuard } from './roles.guard';
import { ApiKeyService } from './api-key.service';
import { AuditService } from '../audit/audit.service';

class CreateApiKeyDto {
  @ApiProperty({ example: 'Cursor IDE Key' })
  @IsString()
  @MinLength(2)
  name!: string;

  @ApiPropertyOptional({ type: [String], example: ['rag:read', 'mcp:read'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  scopes?: string[];

  @ApiPropertyOptional({ example: 90 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  expiresInDays?: number;
}

@ApiTags('API Keys')
@ApiBearerAuth()
@UseGuards(WorkspaceAuthGuard, RolesGuard)
@Controller('auth/api-keys')
export class ApiKeyController {
  constructor(
    private readonly apiKeyService: ApiKeyService,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  @Post()
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Create a scoped workspace API key (kn_live_...) for MCP & SDK access' })
  async create(
    @Body() dto: CreateApiKeyDto,
    @Workspace() workspace: WorkspaceContext,
    @Req() req: Request,
  ) {
    const res = await this.apiKeyService.create({
      organizationId: workspace.organizationId,
      name: dto.name,
      scopes: dto.scopes,
      expiresInDays: dto.expiresInDays,
    });
    this.auditService?.recordFromRequest(workspace, req, 'api_key.create', 'api_key', res.apiKey.id, {
      name: res.apiKey.name,
    });
    return res;
  }

  @Get()
  @ApiOperation({ summary: 'List workspace API keys (masked prefixes only)' })
  async list(@Workspace() workspace: WorkspaceContext) {
    return this.apiKeyService.listByOrganization(workspace.organizationId);
  }

  @Delete(':id')
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Revoke a workspace API key immediately' })
  async revoke(
    @Param('id') id: string,
    @Workspace() workspace: WorkspaceContext,
    @Req() req: Request,
  ) {
    const res = await this.apiKeyService.revoke(id, workspace.organizationId);
    this.auditService?.recordFromRequest(workspace, req, 'api_key.revoke', 'api_key', id);
    return res;
  }
}

