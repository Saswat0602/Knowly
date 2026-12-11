import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsEnum, IsObject, IsOptional, IsString, IsUUID, MinLength } from 'class-validator';
import { ConnectorType } from '@knowly/shared';
import { Workspace, WorkspaceAuthGuard, WorkspaceContext } from '../auth/auth.guard';
import { ConnectorsService } from './connectors.service';

class CreateConnectorDto {
  @ApiProperty()
  @IsUUID('4')
  knowledgeBaseId!: string;

  @ApiProperty({ example: 'Knowly Docs Website' })
  @IsString()
  @MinLength(2)
  name!: string;

  @ApiProperty({ enum: ConnectorType, example: ConnectorType.WEB_URL })
  @IsEnum(ConnectorType)
  type!: ConnectorType;

  @ApiProperty({ example: { url: 'https://docs.example.com' } })
  @IsObject()
  config!: Record<string, unknown>;

  @ApiPropertyOptional({ example: '0 */6 * * *' })
  @IsOptional()
  @IsString()
  syncCron?: string;
}

@ApiTags('Connectors')
@ApiBearerAuth()
@UseGuards(WorkspaceAuthGuard)
@Controller('connectors')
export class ConnectorsController {
  constructor(private readonly connectors: ConnectorsService) {}

  @Get()
  @ApiOperation({ summary: 'List automated data connectors for a Knowledge Base' })
  async list(
    @Query('knowledgeBaseId') knowledgeBaseId: string,
    @Workspace() workspace: WorkspaceContext,
  ) {
    return this.connectors.list(knowledgeBaseId, workspace.organizationId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a Web URL, Sitemap, or GitHub connector and trigger initial sync' })
  async create(@Body() dto: CreateConnectorDto, @Workspace() workspace: WorkspaceContext) {
    return this.connectors.create({
      knowledgeBaseId: dto.knowledgeBaseId,
      organizationId: workspace.organizationId,
      name: dto.name,
      type: dto.type,
      config: dto.config,
      syncCron: dto.syncCron,
    });
  }

  @Post(':id/sync')
  @ApiOperation({ summary: 'Trigger an incremental connector sync (checksum-deduplicated)' })
  async sync(@Param('id') id: string, @Workspace() workspace: WorkspaceContext) {
    return this.connectors.triggerSync(id, workspace.organizationId);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a data connector and unschedule repeatable sync jobs' })
  async remove(@Param('id') id: string, @Workspace() workspace: WorkspaceContext) {
    return this.connectors.delete(id, workspace.organizationId);
  }
}

