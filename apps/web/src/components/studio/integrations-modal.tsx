'use client';

import * as React from 'react';
import {
  ApiKeyDTO,
  ConnectorType,
  DataConnectorDTO,
  McpServerConnectionDTO,
} from '@knowly/shared';
import { Button, Input } from '@knowly/ui';
import { Modal } from 'oryn-ui/modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'oryn-ui/select';
import {
  Check,
  Copy,
  Globe,
  KeyRound,
  Plug,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  createApiKey,
  createConnector,
  createMcpConnection,
  deleteConnector,
  deleteMcpConnection,
  fetchApiKeys,
  fetchConnectors,
  fetchMcpConnections,
  revokeApiKey,
  syncMcpConnection,
  toggleMcpConnection,
  triggerConnectorSync,
} from '@/lib/api-client';

interface IntegrationsModalProps {
  isOpen: boolean;
  selectedKbId: string;
  onClose: () => void;
  onDocumentsUpdated?: () => void;
}

type IntegrationTab = 'keys' | 'mcp' | 'connectors';

/**
 * Unified Integrations Dialog for Workspace API Keys, Knowly MCP Server config,
 * External MCP Client connections, and Web/GitHub Data Connectors.
 */
export function IntegrationsModal({
  isOpen,
  selectedKbId,
  onClose,
  onDocumentsUpdated,
}: IntegrationsModalProps) {
  const [tab, setTab] = React.useState<IntegrationTab>('keys');
  const [copiedId, setCopiedId] = React.useState<string | null>(null);

  // API Keys state
  const [apiKeys, setApiKeys] = React.useState<ApiKeyDTO[]>([]);
  const [newKeyName, setNewKeyName] = React.useState('');
  const [createdRawKey, setCreatedRawKey] = React.useState<string | null>(null);

  // MCP Connections state
  const [mcpList, setMcpList] = React.useState<McpServerConnectionDTO[]>([]);
  const [mcpName, setMcpName] = React.useState('');
  const [mcpUrl, setMcpUrl] = React.useState('');
  const [mcpTransport, setMcpTransport] = React.useState<'streamable_http' | 'sse'>(
    'streamable_http',
  );

  // Connectors state
  const [connectors, setConnectors] = React.useState<DataConnectorDTO[]>([]);
  const [connName, setConnName] = React.useState('');
  const [connType, setConnType] = React.useState<ConnectorType>(ConnectorType.WEB_URL);
  const [connTarget, setConnTarget] = React.useState('');
  const [connCron, setConnCron] = React.useState('');

  const loadAll = React.useCallback(async () => {
    const [keys, mcp, conns] = await Promise.all([
      fetchApiKeys(),
      fetchMcpConnections(),
      selectedKbId ? fetchConnectors(selectedKbId) : Promise.resolve([]),
    ]);
    setApiKeys(keys);
    setMcpList(mcp);
    setConnectors(conns);
  }, [selectedKbId]);

  React.useEffect(() => {
    if (isOpen) {
      setCreatedRawKey(null);
      void loadAll();
    }
  }, [isOpen, loadAll]);

  const copyText = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) return;
    const res = await createApiKey(newKeyName.trim());
    if (res) {
      setCreatedRawKey(res.rawKey);
      setApiKeys((prev) => [res.apiKey, ...prev]);
      setNewKeyName('');
    }
  };

  const handleCreateMcp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mcpName.trim() || !mcpUrl.trim()) return;
    const created = await createMcpConnection({
      name: mcpName.trim(),
      url: mcpUrl.trim(),
      transportType: mcpTransport,
    });
    if (created) {
      setMcpList((prev) => [created, ...prev]);
      setMcpName('');
      setMcpUrl('');
    }
  };

  const handleCreateConnector = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedKbId || !connName.trim() || !connTarget.trim()) return;
    const config =
      connType === ConnectorType.GITHUB
        ? { repo: connTarget.trim(), branch: 'main' }
        : { url: connTarget.trim() };

    const created = await createConnector({
      knowledgeBaseId: selectedKbId,
      name: connName.trim(),
      type: connType,
      config,
      syncCron: connCron.trim() || undefined,
    });
    if (created) {
      setConnectors((prev) => [created, ...prev]);
      setConnName('');
      setConnTarget('');
      setConnCron('');
      onDocumentsUpdated?.();
    }
  };

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        knowly: {
          url: 'http://localhost:4000/api/v1/mcp',
          headers: {
            Authorization: `Bearer ${createdRawKey ?? 'kn_live_YOUR_API_KEY'}`,
          },
        },
      },
    },
    null,
    2,
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="MCP, API Keys & Connectors"
      size="lg"
      backgroundColor="#12151E"
      borderColor="#27272A"
      textColor="#F4F4F5"
      overlayBlur
      className="max-h-[90vh] overflow-y-auto rounded-2xl"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0A0C12] border border-zinc-800">
          {[
            { id: 'keys' as const, label: 'API Keys & MCP Server', icon: KeyRound },
            { id: 'mcp' as const, label: 'External MCP Tools', icon: Plug },
            { id: 'connectors' as const, label: 'Data Connectors', icon: Globe },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                tab === id ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>

        {tab === 'keys' && (
          <div className="space-y-4">
            <form onSubmit={handleCreateKey} className="flex gap-2">
              <Input
                type="text"
                placeholder="Key name (e.g. Cursor IDE, Claude Desktop)"
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" variant="primary" size="sm" disabled={!newKeyName.trim()}>
                Generate Key
              </Button>
            </form>

            {createdRawKey && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5">
                <div className="text-xs font-medium text-emerald-300">
                  Copy your API key now — it will not be shown again:
                </div>
                <div className="flex items-center justify-between gap-2 bg-[#0A0C12] px-3 py-2 rounded-lg border border-zinc-800">
                  <code className="text-xs font-mono text-emerald-200 break-all">
                    {createdRawKey}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText('rawkey', createdRawKey)}
                    className="text-zinc-400 hover:text-white cursor-pointer shrink-0"
                  >
                    {copiedId === 'rawkey' ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2 max-h-44 overflow-y-auto">
              {apiKeys.length === 0 ? (
                <p className="text-xs text-zinc-500 py-2">No workspace API keys created yet.</p>
              ) : (
                apiKeys.map((k) => (
                  <div
                    key={k.id}
                    className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0B0D13] border border-zinc-800/80 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-zinc-200 flex items-center gap-2">
                        <span>{k.name}</span>
                        {k.revokedAt && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-400 font-mono">
                            Revoked
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-zinc-500">
                        {k.keyPrefix}... · {k.scopes.join(', ')}
                      </div>
                    </div>
                    {!k.revokedAt && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (await revokeApiKey(k.id)) {
                            void loadAll();
                          }
                        }}
                        className="text-zinc-500 hover:text-rose-400 p-1 cursor-pointer"
                        title="Revoke key"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="space-y-1.5 pt-2 border-t border-zinc-800">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-300 font-medium">
                  Connect Cursor / Claude / Antigravity to Knowly MCP Server
                </span>
                <button
                  type="button"
                  onClick={() => copyText('snippet', mcpSnippet)}
                  className="inline-flex items-center gap-1 text-zinc-400 hover:text-white cursor-pointer"
                >
                  {copiedId === 'snippet' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>Copy Config</span>
                </button>
              </div>
              <pre className="p-3 rounded-xl bg-[#07080C] border border-zinc-800 text-[11px] font-mono text-zinc-300 overflow-x-auto">
                {mcpSnippet}
              </pre>
            </div>
          </div>
        )}

        {tab === 'mcp' && (
          <div className="space-y-4">
            <form onSubmit={handleCreateMcp} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <div className="sm:col-span-3">
                <Input
                  type="text"
                  placeholder="Server name"
                  value={mcpName}
                  onChange={(e) => setMcpName(e.target.value)}
                />
              </div>
              <div className="sm:col-span-5">
                <Input
                  type="url"
                  placeholder="https://.../mcp"
                  value={mcpUrl}
                  onChange={(e) => setMcpUrl(e.target.value)}
                />
              </div>
              <div className="sm:col-span-2">
                <Select
                  value={mcpTransport}
                  onValueChange={(v) => setMcpTransport(v as 'streamable_http' | 'sse')}
                >
                  <SelectTrigger className="h-9 bg-[#0A0C12] border-zinc-700/80 text-xs text-zinc-100 rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-[#12151E] border-zinc-700/80 text-zinc-100">
                    <SelectItem value="streamable_http" className="text-xs">HTTP</SelectItem>
                    <SelectItem value="sse" className="text-xs">SSE</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" variant="primary" size="sm" className="w-full h-9">
                  Connect
                </Button>
              </div>
            </form>

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {mcpList.length === 0 ? (
                <p className="text-xs text-zinc-500 py-3">
                  No external MCP servers connected yet. Connected tools become available automatically in Agentic mode.
                </p>
              ) : (
                mcpList.map((conn) => (
                  <div
                    key={conn.id}
                    className="p-3 rounded-xl bg-[#0B0D13] border border-zinc-800/80 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="font-medium text-white flex items-center gap-2">
                        <span>{conn.name}</span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                          {conn.lastSyncedTools.length} tools
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-zinc-500 truncate">{conn.url}</div>
                      {conn.lastError && (
                        <div className="text-[11px] text-rose-400">{conn.lastError}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await toggleMcpConnection(conn.id, !conn.enabled);
                          void loadAll();
                        }}
                        className={`px-2 py-1 rounded text-[11px] cursor-pointer ${
                          conn.enabled
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        {conn.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await syncMcpConnection(conn.id);
                          void loadAll();
                        }}
                        className="p-1.5 text-zinc-400 hover:text-white cursor-pointer"
                        title="Sync tools"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteMcpConnection(conn.id);
                          void loadAll();
                        }}
                        className="p-1.5 text-zinc-500 hover:text-rose-400 cursor-pointer"
                        title="Remove"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === 'connectors' && (
          <div className="space-y-4">
            <form onSubmit={handleCreateConnector} className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <div className="sm:col-span-4">
                  <Input
                    type="text"
                    placeholder="Connector name"
                    value={connName}
                    onChange={(e) => setConnName(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-3">
                  <Select
                    value={connType}
                    onValueChange={(v) => setConnType(v as ConnectorType)}
                  >
                    <SelectTrigger className="h-9 bg-[#0A0C12] border-zinc-700/80 text-xs text-zinc-100 rounded-lg">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-[#12151E] border-zinc-700/80 text-zinc-100">
                      <SelectItem value={ConnectorType.WEB_URL} className="text-xs">Web URL</SelectItem>
                      <SelectItem value={ConnectorType.SITEMAP} className="text-xs">Sitemap XML</SelectItem>
                      <SelectItem value={ConnectorType.GITHUB} className="text-xs">GitHub Repo</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="sm:col-span-5">
                  <Input
                    type="text"
                    placeholder={
                      connType === ConnectorType.GITHUB
                        ? 'owner/repo (e.g. vercel/next.js)'
                        : 'https://docs.example.com/guide'
                    }
                    value={connTarget}
                    onChange={(e) => setConnTarget(e.target.value)}
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="text"
                  placeholder="Optional cron schedule (e.g. 0 */6 * * *)"
                  value={connCron}
                  onChange={(e) => setConnCron(e.target.value)}
                  className="flex-1 font-mono"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={!selectedKbId || !connName.trim() || !connTarget.trim()}
                >
                  Add &amp; Sync
                </Button>
              </div>
            </form>

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {connectors.length === 0 ? (
                <p className="text-xs text-zinc-500 py-3">
                  No automated connectors configured for this Knowledge Base yet.
                </p>
              ) : (
                connectors.map((c) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-xl bg-[#0B0D13] border border-zinc-800/80 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-medium text-white flex items-center gap-2">
                        <span>{c.name}</span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                          {c.type}
                        </span>
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                            c.status === 'FAILED'
                              ? 'bg-rose-500/15 text-rose-300'
                              : c.status === 'SYNCING' || c.status === 'QUEUED'
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-emerald-500/15 text-emerald-300'
                          }`}
                        >
                          {c.status}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-zinc-500 truncate">
                        {String(c.config.url ?? c.config.repo ?? '')} · {c.documentCount ?? 0} docs
                      </div>
                      {c.lastError && <div className="text-[11px] text-rose-400">{c.lastError}</div>}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await triggerConnectorSync(c.id);
                          void loadAll();
                          onDocumentsUpdated?.();
                        }}
                        className="p-1.5 text-zinc-400 hover:text-white cursor-pointer"
                        title="Sync now"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteConnector(c.id);
                          void loadAll();
                        }}
                        className="p-1.5 text-zinc-500 hover:text-rose-400 cursor-pointer"
                        title="Delete connector"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

