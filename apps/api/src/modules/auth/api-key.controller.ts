import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsArray, IsInt, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';
import { UserRole } from '@knowly/shared';
import { Workspace, WorkspaceAuthGuard, WorkspaceContext } from './auth.guard';
import { Roles } from './roles.decorator';
import { RolesGuard } from './roles.guard';
import { ApiKeyService } from './api-key.service';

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
  constructor(private readonly apiKeyService: ApiKeyService) {}

  @Post()
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Create a scoped workspace API key (kn_live_...) for MCP & SDK access' })
  async create(@Body() dto: CreateApiKeyDto, @Workspace() workspace: WorkspaceContext) {
    return this.apiKeyService.create({
      organizationId: workspace.organizationId,
      name: dto.name,
      scopes: dto.scopes,
      expiresInDays: dto.expiresInDays,
    });
  }

  @Get()
  @ApiOperation({ summary: 'List workspace API keys (masked prefixes only)' })
  async list(@Workspace() workspace: WorkspaceContext) {
    return this.apiKeyService.listByOrganization(workspace.organizationId);
  }

  @Delete(':id')
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Revoke a workspace API key immediately' })
  async revoke(@Param('id') id: string, @Workspace() workspace: WorkspaceContext) {
    return this.apiKeyService.revoke(id, workspace.organizationId);
  }
}

