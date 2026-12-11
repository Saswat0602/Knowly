import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsObject, IsOptional, IsString, IsUrl, MinLength } from 'class-validator';
import { Workspace, WorkspaceAuthGuard, WorkspaceContext } from '../auth/auth.guard';
import { McpClientService } from './mcp-client.service';

class CreateMcpConnectionDto {
  @ApiProperty({ example: 'Internal Engineering MCP' })
  @IsString()
  @MinLength(2)
  name!: string;

  @ApiPropertyOptional({ enum: ['streamable_http', 'sse'], default: 'streamable_http' })
  @IsOptional()
  @IsIn(['streamable_http', 'sse'])
  transportType?: 'streamable_http' | 'sse';

  @ApiProperty({ example: 'https://mcp.example.com/mcp' })
  @IsUrl({ require_tld: false, require_protocol: true })
  url!: string;

  @ApiPropertyOptional({ description: 'Optional HTTP headers (e.g. Authorization)' })
  @IsOptional()
  @IsObject()
  headers?: Record<string, string>;
}

class ToggleMcpConnectionDto {
  @IsBoolean()
  enabled!: boolean;
}

@ApiTags('MCP Connections')
@ApiBearerAuth()
@UseGuards(WorkspaceAuthGuard)
@Controller('mcp/connections')
export class McpConnectionsController {
  constructor(private readonly mcpClient: McpClientService) {}

  @Get()
  @ApiOperation({ summary: 'List external MCP server connections configured for this workspace' })
  async list(@Workspace() workspace: WorkspaceContext) {
    return this.mcpClient.list(workspace.organizationId);
  }

  @Post()
  @ApiOperation({ summary: 'Register an external MCP server and discover its tools' })
  async create(@Body() dto: CreateMcpConnectionDto, @Workspace() workspace: WorkspaceContext) {
    return this.mcpClient.create({
      organizationId: workspace.organizationId,
      name: dto.name,
      transportType: dto.transportType,
      url: dto.url,
      headers: dto.headers,
    });
  }

  @Post(':id/sync')
  @ApiOperation({ summary: 'Re-sync discovered tools from an external MCP server' })
  async sync(@Param('id') id: string, @Workspace() workspace: WorkspaceContext) {
    return this.mcpClient.syncTools(id, workspace.organizationId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Enable or disable an external MCP server connection' })
  async toggle(
    @Param('id') id: string,
    @Body() dto: ToggleMcpConnectionDto,
    @Workspace() workspace: WorkspaceContext,
  ) {
    return this.mcpClient.setEnabled(id, workspace.organizationId, dto.enabled);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remove an external MCP server connection' })
  async remove(@Param('id') id: string, @Workspace() workspace: WorkspaceContext) {
    return this.mcpClient.delete(id, workspace.organizationId);
  }
}

