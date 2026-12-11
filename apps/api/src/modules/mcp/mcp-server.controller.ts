import { All, Controller, Logger, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { Workspace, WorkspaceAuthGuard, WorkspaceContext } from '../auth/auth.guard';
import { McpServerService } from './mcp-server.service';

/**
 * Stateless Streamable HTTP MCP Server endpoint (/api/v1/mcp).
 * External IDEs and agents (Cursor, Claude Desktop, Antigravity) authenticate via
 * `Authorization: Bearer kn_live_...`.
 */
@ApiTags('MCP Server')
@ApiBearerAuth()
@UseGuards(WorkspaceAuthGuard)
@Controller('mcp')
export class McpServerController {
  private readonly logger = new Logger(McpServerController.name);

  constructor(private readonly mcpServerService: McpServerService) {}

  @All()
  @ApiOperation({ summary: 'Knowly MCP Streamable HTTP endpoint (POST/GET/DELETE)' })
  async handleMcpRequest(
    @Req() req: Request,
    @Res() res: Response,
    @Workspace() workspace: WorkspaceContext,
  ): Promise<void> {
    const server = this.mcpServerService.createScopedServer(workspace);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    res.on('close', () => {
      void transport.close().catch(() => undefined);
      void server.close().catch(() => undefined);
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`MCP transport error: ${message}`);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal MCP server error' },
          id: null,
        });
      }
    }
  }
}

