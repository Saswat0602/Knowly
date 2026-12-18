import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { wrapUntrustedToolData, type AgentToolDefinition } from '@knowly/ai-core';
import type { McpServerConnectionDTO, McpToolSummaryDTO } from '@knowly/shared';
import { assertSafeExternalUrlWithDns } from '@knowly/shared/security';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Classifies remote MCP tools as 'sensitive' when their name indicates a state-mutating
 * operation (create/update/delete/write/send/execute/drop/patch/put/etc.), or 'safe' for reads.
 */
export function classifyMcpToolSensitivity(toolName: string): 'safe' | 'sensitive' {
  const normalized = toolName.replace(/[^a-zA-Z0-9]+/g, ' ').trim();
  return /\b(create|update|delete|remove|write|post|send|execute|drop|patch|put|upsert|trigger|dispatch|approve|revoke|modify|insert)\b/i.test(
    normalized,
  )
    ? 'sensitive'
    : 'safe';
}

/**
 * Manages workspace external MCP server connections and wraps discovered remote tools
 * as AgentToolDefinition entries for AgentWorkflowService.
 */
@Injectable()
export class McpClientService {
  private readonly logger = new Logger(McpClientService.name);

  constructor(private readonly prisma: PrismaService) {}

  private mapToDTO(row: {
    id: string;
    name: string;
    transportType: string;
    url: string;
    headersJson: unknown;
    enabled: boolean;
    lastSyncedTools: unknown;
    lastError: string | null;
    lastSyncedAt: Date | null;
    createdAt: Date;
  }): McpServerConnectionDTO {
    const tools = Array.isArray(row.lastSyncedTools)
      ? (row.lastSyncedTools as McpToolSummaryDTO[])
      : [];
    const headersObj =
      row.headersJson && typeof row.headersJson === 'object'
        ? (row.headersJson as Record<string, unknown>)
        : {};
    return {
      id: row.id,
      name: row.name,
      transportType: row.transportType === 'sse' ? 'sse' : 'streamable_http',
      url: row.url,
      enabled: row.enabled,
      hasCustomHeaders: Object.keys(headersObj).length > 0,
      lastSyncedTools: tools,
      lastError: row.lastError ?? undefined,
      lastSyncedAt: row.lastSyncedAt?.toISOString(),
      createdAt: row.createdAt.toISOString(),
    };
  }

  async list(organizationId: string): Promise<McpServerConnectionDTO[]> {
    const rows = await this.prisma.mcpServerConnection.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.mapToDTO(r));
  }

  async create(params: {
    organizationId: string;
    name: string;
    transportType?: 'streamable_http' | 'sse';
    url: string;
    headers?: Record<string, string>;
  }): Promise<McpServerConnectionDTO> {
    const parsedUrl = await assertSafeExternalUrlWithDns(params.url, {
      createError: (msg) => new BadRequestException(msg),
    });
    const created = await this.prisma.mcpServerConnection.create({
      data: {
        organizationId: params.organizationId,
        name: params.name.trim(),
        transportType: params.transportType ?? 'streamable_http',
        url: parsedUrl.toString(),
        headersJson: params.headers ? (params.headers as object) : undefined,
        enabled: true,
      },
    });

    // Best-effort initial tool discovery
    return this.syncTools(created.id, params.organizationId);
  }

  async setEnabled(
    id: string,
    organizationId: string,
    enabled: boolean,
  ): Promise<McpServerConnectionDTO> {
    const existing = await this.prisma.mcpServerConnection.findFirst({
      where: { id, organizationId },
    });
    if (!existing) {
      throw new NotFoundException(`MCP connection ${id} not found`);
    }
    const updated = await this.prisma.mcpServerConnection.update({
      where: { id },
      data: { enabled },
    });
    return this.mapToDTO(updated);
  }

  async delete(id: string, organizationId: string): Promise<{ success: boolean; id: string }> {
    const existing = await this.prisma.mcpServerConnection.findFirst({
      where: { id, organizationId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException(`MCP connection ${id} not found`);
    }
    await this.prisma.mcpServerConnection.delete({ where: { id } });
    return { success: true, id };
  }

  private async withClient<T>(
    conn: { url: string; transportType: string; headersJson: unknown },
    fn: (client: Client) => Promise<T>,
  ): Promise<T> {
    const targetUrl = await assertSafeExternalUrlWithDns(conn.url, {
      createError: (msg) => new BadRequestException(msg),
    });
    const headers =
      conn.headersJson && typeof conn.headersJson === 'object'
        ? (conn.headersJson as Record<string, string>)
        : undefined;

    const client = new Client({ name: 'knowly-mcp-client', version: '1.0.0' });
    const transport =
      conn.transportType === 'sse'
        ? new SSEClientTransport(targetUrl, headers ? { requestInit: { headers } } : undefined)
        : new StreamableHTTPClientTransport(
            targetUrl,
            headers ? { requestInit: { headers } } : undefined,
          );

    await client.connect(transport);
    try {
      return await fn(client);
    } finally {
      await client.close().catch(() => undefined);
    }
  }

  async syncTools(id: string, organizationId: string): Promise<McpServerConnectionDTO> {
    const conn = await this.prisma.mcpServerConnection.findFirst({
      where: { id, organizationId },
    });
    if (!conn) {
      throw new NotFoundException(`MCP connection ${id} not found`);
    }

    try {
      const listed = await this.withClient(conn, (client) => client.listTools());
      const summaries: McpToolSummaryDTO[] = listed.tools.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema as Record<string, unknown>,
      }));

      const updated = await this.prisma.mcpServerConnection.update({
        where: { id },
        data: {
          lastSyncedTools: summaries as unknown as object,
          lastError: null,
          lastSyncedAt: new Date(),
        },
      });
      return this.mapToDTO(updated);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Failed syncing MCP tools from ${conn.name}: ${msg}`);
      const updated = await this.prisma.mcpServerConnection.update({
        where: { id },
        data: { lastError: msg },
      });
      return this.mapToDTO(updated);
    }
  }

  /**
   * Builds dynamic AgentToolDefinition wrappers for all enabled external MCP connections
   * in the workspace so AgentWorkflowService can invoke them seamlessly.
   */
  async loadAgentToolsForWorkspace(organizationId?: string): Promise<AgentToolDefinition[]> {
    if (!organizationId) return [];

    const connections = await this.prisma.mcpServerConnection.findMany({
      where: { organizationId, enabled: true },
    });

    const tools: AgentToolDefinition[] = [];
    const dynamicSchema = z.record(z.string(), z.unknown()) as unknown as z.ZodType<
      Record<string, unknown>
    >;

    for (const conn of connections) {
      const synced = Array.isArray(conn.lastSyncedTools)
        ? (conn.lastSyncedTools as unknown as McpToolSummaryDTO[])
        : [];
      const prefix = conn.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');

      for (const toolMeta of synced) {
        const safeName = `mcp_${prefix || 'ext'}__${toolMeta.name}`;
        const sensitivity = classifyMcpToolSensitivity(toolMeta.name);
        tools.push({
          name: safeName,
          description: `[External MCP: ${conn.name}] ${toolMeta.description || toolMeta.name}`,
          parametersDescription: JSON.stringify(toolMeta.inputSchema ?? { type: 'object' }),
          parameterSchema: dynamicSchema,
          sensitivity,
          requiresApproval: true,
          execute: async (rawArgs) => {
            try {
              const result = await this.withClient(conn, (client) =>
                client.callTool({ name: toolMeta.name, arguments: rawArgs }),
              );
              const contentBlocks = Array.isArray(result.content) ? result.content : [];
              const text = contentBlocks
                .map((b) => {
                  const rec = b as { type?: string; text?: string };
                  return rec.type === 'text' && rec.text ? rec.text : JSON.stringify(b);
                })
                .join('\n')
                .trim();
              const rawSummary = text
                ? text.slice(0, 1200)
                : `Executed ${toolMeta.name} via ${conn.name}`;
              return {
                summary: wrapUntrustedToolData(`mcp:${conn.name}:${toolMeta.name}`, rawSummary),
              };
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err);
              return { summary: `External MCP tool ${toolMeta.name} failed: ${msg}` };
            }
          },
        });
      }
    }

    return tools;
  }
}

