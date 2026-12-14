'use client';

import * as React from 'react';
import type { McpServerConnectionDTO } from '@knowly/shared';
import { Badge } from 'oryn-ui/badge';
import { Button } from 'oryn-ui/button';
import { Card } from 'oryn-ui/card';
import { EmptyState } from 'oryn-ui/empty-state';
import { Input } from 'oryn-ui/input';
import { Switch } from 'oryn-ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'oryn-ui/select';
import { Plug, RefreshCw, Trash2 } from 'lucide-react';

interface McpServersTabProps {
  mcpList: McpServerConnectionDTO[];
  onConnect: (payload: {
    name: string;
    url: string;
    transportType: 'streamable_http' | 'sse';
  }) => Promise<McpServerConnectionDTO | null>;
  onToggle: (id: string, enabled: boolean) => Promise<void>;
  onSync: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

/** External MCP server connections manager for Agentic HITL tool execution. */
export function McpServersTab({
  mcpList,
  onConnect,
  onToggle,
  onSync,
  onDelete,
}: McpServersTabProps) {
  const [name, setName] = React.useState('');
  const [url, setUrl] = React.useState('');
  const [transport, setTransport] = React.useState<'streamable_http' | 'sse'>(
    'streamable_http',
  );

  const transportLabel =
    transport === 'streamable_http' ? 'Streamable HTTP' : 'SSE Transport';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !url.trim()) return;
    if (await onConnect({ name: name.trim(), url: url.trim(), transportType: transport })) {
      setName('');
      setUrl('');
    }
  };

  return (
    <Card className="rounded-2xl border-white/[0.06] bg-[#10131C] p-6 space-y-5 shadow-none">
      <div>
        <h2 className="text-sm font-semibold text-white">External MCP Tool Servers</h2>
        <p className="text-xs text-zinc-400 mt-0.5">
          Synced external MCP tools automatically appear in Agentic mode behind Human-in-the-Loop approval.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-3">
          <Input
            id="mcp-server-name"
            type="text"
            placeholder="Server name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-10 bg-[#090A0F] border-white/[0.08] text-xs"
          />
        </div>
        <div className="sm:col-span-4">
          <Input
            id="mcp-server-url"
            type="url"
            placeholder="https://.../mcp"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className="h-10 bg-[#090A0F] border-white/[0.08] text-xs"
          />
        </div>
        <div className="sm:col-span-3">
          <Select
            value={transport}
            onValueChange={(v) => setTransport(v as 'streamable_http' | 'sse')}
          >
            <SelectTrigger
              className="h-10 bg-[#090A0F] border-white/[0.08] text-xs text-zinc-100 rounded-lg"
              aria-label="MCP transport type"
            >
              <SelectValue>{transportLabel}</SelectValue>
            </SelectTrigger>
            <SelectContent className="bg-[#151823] border-white/[0.08] text-zinc-100">
              <SelectItem value="streamable_http" className="text-xs">
                Streamable HTTP
              </SelectItem>
              <SelectItem value="sse" className="text-xs">
                SSE Transport
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="sm:col-span-2">
          <Button
            type="submit"
            variant="default"
            size="default"
            className="w-full h-10"
            disabled={!name.trim() || !url.trim()}
          >
            Connect
          </Button>
        </div>
      </form>

      <div className="divide-y divide-white/[0.05]">
        {mcpList.length === 0 ? (
          <EmptyState
            icon={Plug}
            title="No external MCP servers"
            description="No external MCP servers connected yet."
            className="py-8"
          />
        ) : (
          mcpList.map((conn) => (
            <div
              key={conn.id}
              className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div className="min-w-0 space-y-1">
                <div className="font-medium text-white flex items-center gap-2">
                  <span>{conn.name}</span>
                  <Badge
                    variant="secondary"
                    size="sm"
                    className="text-[11px] font-mono px-2 py-0.5 rounded bg-white/[0.06] text-zinc-300"
                  >
                    {conn.lastSyncedTools.length} tools
                  </Badge>
                </div>
                <div className="text-[11px] font-mono text-zinc-500 truncate">{conn.url}</div>
                {conn.lastError && <div className="text-xs text-rose-400">{conn.lastError}</div>}
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <Switch
                  size="sm"
                  checked={conn.enabled}
                  onCheckedChange={(checked) => void onToggle(conn.id, checked)}
                  aria-label={`Toggle ${conn.name}`}
                />
                <span className="text-xs text-zinc-400 w-14">
                  {conn.enabled ? 'Enabled' : 'Disabled'}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => void onSync(conn.id)}
                  className="h-9 w-9 text-zinc-400 hover:text-white hover:bg-white/[0.06]"
                  title="Sync tools"
                  aria-label={`Sync ${conn.name}`}
                >
                  <RefreshCw className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => void onDelete(conn.id)}
                  className="h-9 w-9 text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10"
                  title="Remove"
                  aria-label={`Remove ${conn.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}

