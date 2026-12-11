import { Body, Controller, Delete, Get, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsIn, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { LLMProviderType, UserRole } from '@knowly/shared';
import { Workspace, WorkspaceAuthGuard, WorkspaceContext } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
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
  constructor(private readonly vaultService: VaultService) {}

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
  ) {
    return this.vaultService.upsertConfig(workspace.organizationId, dto);
  }

  @Delete()
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Remove workspace encrypted LLM key vault entry (OWNER/ADMIN only)' })
  async deleteConfig(@Workspace() workspace: WorkspaceContext) {
    return this.vaultService.deleteConfig(workspace.organizationId);
  }
}

