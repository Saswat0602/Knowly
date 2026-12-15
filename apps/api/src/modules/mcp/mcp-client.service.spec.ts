import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { McpClientService } from './mcp-client.service';
import type { PrismaService } from '../prisma/prisma.service';

describe('McpClientService', () => {
  it('loadAgentToolsForWorkspace maps enabled synced MCP tools with safe prefixed names', async () => {
    const mockPrisma = {
      mcpServerConnection: {
        findMany: async () => [
          {
            id: 'conn-1',
            name: 'GitHub Tools',
            transportType: 'streamable_http',
            url: 'https://mcp.example.com/github',
            headersJson: null,
            enabled: true,
            lastSyncedTools: [
              {
                name: 'get_issue',
                description: 'Fetch GitHub issue',
                inputSchema: { type: 'object', properties: { number: { type: 'number' } } },
              },
              {
                name: 'create_issue',
                description: 'Create GitHub issue',
                inputSchema: { type: 'object', properties: { title: { type: 'string' } } },
              },
            ],
          },
        ],
      },
    } as unknown as PrismaService;

    const service = new McpClientService(mockPrisma);
    const tools = await service.loadAgentToolsForWorkspace('org-1');

    assert.equal(tools.length, 2);
    assert.equal(tools[0]?.name, 'mcp_github_tools__get_issue');
    assert.equal(tools[0]?.sensitivity, 'safe');
    assert.equal(tools[1]?.name, 'mcp_github_tools__create_issue');
    assert.equal(tools[1]?.sensitivity, 'sensitive');
    assert.equal(tools[1]?.requiresApproval, true);
    assert.ok(tools[0]?.description.includes('[External MCP: GitHub Tools]'));
  });
});

