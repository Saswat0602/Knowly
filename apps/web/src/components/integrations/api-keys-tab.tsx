'use client';

import * as React from 'react';
import type { ApiKeyDTO, CreateApiKeyResponseDTO } from '@knowly/shared';
import { Alert } from 'oryn-ui/alert';
import { Badge } from 'oryn-ui/badge';
import { Button } from 'oryn-ui/button';
import { Card } from 'oryn-ui/card';
import { EmptyState } from 'oryn-ui/empty-state';
import { Input } from 'oryn-ui/input';
import { Check, Copy, KeyRound, Trash2 } from 'lucide-react';
import { API_BASE_URL } from '@/services/http/axios-client';

interface ApiKeysTabProps {
  apiKeys: ApiKeyDTO[];
  createdRawKey: string | null;
  onCreateKey: (name: string) => Promise<CreateApiKeyResponseDTO | null>;
  onRevokeKey: (id: string) => Promise<void>;
}

/** Workspace API Keys CRUD and Knowly Streamable HTTP MCP client config snippet. */
export function ApiKeysTab({
  apiKeys,
  createdRawKey,
  onCreateKey,
  onRevokeKey,
}: ApiKeysTabProps) {
  const [newKeyName, setNewKeyName] = React.useState('');
  const [copiedId, setCopiedId] = React.useState<string | null>(null);

  const copyText = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) return;
    if (await onCreateKey(newKeyName)) setNewKeyName('');
  };

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        knowly: {
          type: 'http',
          url: `${API_BASE_URL}/mcp`,
          headers: {
            Authorization: `Bearer ${createdRawKey || 'kn_live_your_api_key_here'}`,
          },
        },
      },
    },
    null,
    2,
  );

  return (
    <div className="space-y-6">
      <Card className="rounded-2xl border-white/[0.06] bg-[#10131C] p-6 space-y-4 shadow-none">
        <div>
          <h2 className="text-sm font-semibold text-white">Workspace API Keys</h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Authenticate IDE clients (Cursor, Claude Desktop, Antigravity) or REST calls.
          </p>
        </div>

        <form onSubmit={handleCreate} className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
          <Input
            id="integrations-new-key-name"
            type="text"
            placeholder="Key label (e.g. Cursor Dev Machine)"
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
            className="flex-1 min-w-[200px] h-10 bg-[#090A0F] border-white/[0.08] text-xs"
          />
          <Button
            type="submit"
            variant="default"
            size="default"
            className="h-10 px-4 shrink-0"
            disabled={!newKeyName.trim()}
          >
            Create API Key
          </Button>
        </form>

        {createdRawKey && (
          <Alert
            variant="success"
            size="sm"
            className="rounded-xl bg-emerald-500/10 border-emerald-500/25 space-y-2 text-xs"
          >
            <div className="space-y-2">
              <div className="text-emerald-300 font-medium">
                Copy your new API key now — it is shown once:
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 p-2.5 rounded-lg bg-[#090A0F] font-mono text-zinc-100 truncate">
                  {createdRawKey}
                </code>
                <Button
                  type="button"
                  size="default"
                  variant="secondary"
                  className="h-9 shrink-0"
                  onClick={() => copyText('rawKey', createdRawKey)}
                >
                  {copiedId === 'rawKey' ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>Copy</span>
                </Button>
              </div>
            </div>
          </Alert>
        )}

        <div className="divide-y divide-white/[0.05]">
          {apiKeys.length === 0 ? (
            <EmptyState
              icon={KeyRound}
              title="No workspace API keys"
              description="No workspace API keys created yet."
              className="py-8"
            />
          ) : (
            apiKeys.map((k) => (
              <div key={k.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-white flex items-center gap-2">
                    <span>{k.name}</span>
                    {k.revokedAt && (
                      <Badge
                        variant="destructive"
                        size="sm"
                        className="text-[11px] px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border-0 font-mono"
                      >
                        Revoked
                      </Badge>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-zinc-500 mt-0.5">
                    {k.keyPrefix}... · {k.scopes.join(', ')}
                  </div>
                </div>
                {!k.revokedAt && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => void onRevokeKey(k.id)}
                    className="h-9 w-9 text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10"
                    title="Revoke key"
                    aria-label={`Revoke ${k.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      </Card>

      <Card className="rounded-2xl border-white/[0.06] bg-[#10131C] p-6 space-y-3 shadow-none">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">Knowly MCP Server Config</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Add to Cursor, Claude Desktop, or Antigravity MCP settings.
            </p>
          </div>
          <Button
            type="button"
            size="default"
            variant="secondary"
            className="h-9 shrink-0"
            onClick={() => copyText('snippet', mcpSnippet)}
          >
            {copiedId === 'snippet' ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copiedId === 'snippet' ? 'Copied' : 'Copy JSON'}</span>
          </Button>
        </div>
        <pre className="p-4 rounded-xl bg-[#090A0F] text-xs font-mono text-zinc-300 overflow-x-auto">
          {mcpSnippet}
        </pre>
      </Card>
    </div>
  );
}

