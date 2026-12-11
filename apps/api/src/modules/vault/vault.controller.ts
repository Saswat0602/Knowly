import { Body, Controller, Delete, Get, Optional, Put, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsIn, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { LLMProviderType, UserRole } from '@knowly/shared';
import { Workspace, WorkspaceAuthGuard, WorkspaceContext } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AuditService } from '../audit/audit.service';
import { VaultService } from './vault.service';

export class UpsertVaultProviderDto {
  @IsIn(['anthropic', 'openrouter', 'groq', 'gemini', 'openai', 'custom', 'mock'])
  provider!: LLMProviderType;

  @IsOptional()
  @IsString()
  apiKey?: string;

  @IsOptional()
  @IsString()
  model?: string;

  @IsOptional()
  @IsString()
  baseURL?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  monthlyBudgetUsd?: number;
}

@ApiTags('Key Vault')
@ApiBearerAuth()
@UseGuards(WorkspaceAuthGuard, RolesGuard)
@Controller('vault/provider')
export class VaultController {
  constructor(
    private readonly vaultService: VaultService,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  @Get()
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Get masked workspace LLM provider configuration (OWNER/ADMIN only)' })
  async getConfig(@Workspace() workspace: WorkspaceContext) {
    const config = await this.vaultService.getPublicConfig(workspace.organizationId);
    return { configured: Boolean(config), config };
  }

  @Put()
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiOperation({
    summary: 'Save or update AES-256-GCM encrypted workspace LLM key & monthly budget (OWNER/ADMIN only)',
  })
  async upsertConfig(
    @Body() dto: UpsertVaultProviderDto,
    @Workspace() workspace: WorkspaceContext,
    @Req() req: Request,
  ) {
    const updated = await this.vaultService.upsertConfig(workspace.organizationId, dto);
    this.auditService?.recordFromRequest(workspace, req, 'vault.upsert', 'vault', updated.id, {
      provider: updated.provider,
      monthlyBudgetUsd: updated.monthlyBudgetUsd,
    });
    return updated;
  }

  @Delete()
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Remove workspace encrypted LLM key vault entry (OWNER/ADMIN only)' })
  async deleteConfig(@Workspace() workspace: WorkspaceContext, @Req() req: Request) {
    const res = await this.vaultService.deleteConfig(workspace.organizationId);
    this.auditService?.recordFromRequest(workspace, req, 'vault.delete', 'vault');
    return res;
  }
}

