'use client';

import * as React from 'react';
import { ConnectorType, DataConnectorDTO, KnowledgeBaseDTO } from '@knowly/shared';
import { Badge } from 'oryn-ui/badge';
import { Button } from 'oryn-ui/button';
import { Card } from 'oryn-ui/card';
import { EmptyState } from 'oryn-ui/empty-state';
import { Input } from 'oryn-ui/input';
import { PasswordInput } from 'oryn-ui/password-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'oryn-ui/select';
import { Globe, RefreshCw, Trash2 } from 'lucide-react';

const CONNECTOR_LABELS: Record<
  ConnectorType,
  { label: string; placeholder: string; hint: string }
> = {
  [ConnectorType.WEB_URL]: {
    label: 'Web URL',
    placeholder: 'https://docs.example.com/guide',
    hint: 'Crawls & extracts clean Markdown from a single page',
  },
  [ConnectorType.SITEMAP]: {
    label: 'Sitemap XML',
    placeholder: 'https://docs.example.com/sitemap.xml',
    hint: 'Discovers and syncs URLs from an XML sitemap',
  },
  [ConnectorType.GITHUB]: {
    label: 'GitHub Repo',
    placeholder: 'owner/repo (e.g. vercel/next.js)',
    hint: 'Imports repository documentation, source code, or both',
  },
  [ConnectorType.NOTION]: {
    label: 'Notion Page / Database',
    placeholder: 'Notion page or database ID',
    hint: 'Requires NOTION_TOKEN or per-connector secret',
  },
  [ConnectorType.GOOGLE_DRIVE]: {
    label: 'Google Drive Folder',
    placeholder: 'Google Drive folder ID',
    hint: 'Exports Docs/Sheets/Markdown via Google Drive API',
  },
};

interface ConnectorsTabProps {
  kbs: KnowledgeBaseDTO[];
  selectedKbId: string;
  connectors: DataConnectorDTO[];
  onSelectKb: (kbId: string) => void;
  onAddConnector: (payload: {
    name: string;
    type: ConnectorType;
    config: Record<string, unknown>;
    syncCron?: string;
  }) => Promise<DataConnectorDTO | null>;
  onSyncConnector: (id: string) => Promise<void>;
  onDeleteConnector: (id: string) => Promise<void>;
}

/** Automated Web, Sitemap, GitHub, Notion, and Google Drive connectors manager. */
export function ConnectorsTab({
  kbs,
  selectedKbId,
  connectors,
  onSelectKb,
  onAddConnector,
  onSyncConnector,
  onDeleteConnector,
}: ConnectorsTabProps) {
  const [name, setName] = React.useState('');
  const [type, setType] = React.useState<ConnectorType>(ConnectorType.WEB_URL);
  const [target, setTarget] = React.useState('');
  const [cron, setCron] = React.useState('');
  const [secret, setSecret] = React.useState('');
  const [githubMode, setGithubMode] = React.useState<'docs' | 'code' | 'all'>('docs');
  const [githubBranch, setGithubBranch] = React.useState('main');
  const [githubIncludePaths, setGithubIncludePaths] = React.useState('');

  const selectedKbLabel =
    kbs.find((k) => k.id === selectedKbId)?.name ?? 'Select Knowledge Base';
  const meta = CONNECTOR_LABELS[type];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedKbId || !name.trim() || !target.trim()) return;
    const rawTarget = target.trim();
    const parsedIncludePaths = githubIncludePaths
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);

    const config: Record<string, unknown> =
      type === ConnectorType.GITHUB
        ? {
            repo: rawTarget,
            branch: githubBranch.trim() || 'main',
            contentMode: githubMode,
            ...(parsedIncludePaths.length > 0 ? { includePaths: parsedIncludePaths } : {}),
            ...(secret.trim() ? { githubToken: secret.trim() } : {}),
          }
        : type === ConnectorType.NOTION
          ? { pageId: rawTarget, ...(secret.trim() ? { accessToken: secret.trim() } : {}) }
          : type === ConnectorType.GOOGLE_DRIVE
            ? { folderId: rawTarget, ...(secret.trim() ? { accessToken: secret.trim() } : {}) }
            : { url: rawTarget };

    if (
      await onAddConnector({
        name: name.trim(),
        type,
        config,
        syncCron: cron.trim() || undefined,
      })
    ) {
      setName('');
      setTarget('');
      setCron('');
      setSecret('');
    }
  };

  return (
    <Card className="rounded-2xl border-white/[0.06] bg-[#10131C] p-6 space-y-5 shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Automated Data Connectors</h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Schedule ingestion from Web URLs, Sitemaps, GitHub repositories, Notion, and Google Drive.
          </p>
        </div>
        <Select value={selectedKbId} onValueChange={onSelectKb}>
          <SelectTrigger
            className="h-9 w-56 bg-[#090A0F] border-white/[0.08] text-xs text-zinc-100 rounded-lg"
            aria-label="Target Knowledge Base"
          >
            <SelectValue>{selectedKbLabel}</SelectValue>
          </SelectTrigger>
          <SelectContent className="bg-[#151823] border-white/[0.08] text-zinc-100">
            {kbs.map((kb) => (
              <SelectItem key={kb.id} value={kb.id} className="text-xs">
                {kb.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-3">
            <Input
              id="connector-name"
              type="text"
              placeholder="Connector name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-10 bg-[#090A0F] border-white/[0.08] text-xs"
            />
          </div>
          <div className="sm:col-span-4">
            <Select value={type} onValueChange={(v) => setType(v as ConnectorType)}>
              <SelectTrigger
                className="h-10 bg-[#090A0F] border-white/[0.08] text-xs text-zinc-100 rounded-lg"
                aria-label="Connector type"
              >
                <SelectValue>{meta.label}</SelectValue>
              </SelectTrigger>
              <SelectContent className="bg-[#151823] border-white/[0.08] text-zinc-100">
                {Object.entries(CONNECTOR_LABELS).map(([k, item]) => (
                  <SelectItem key={k} value={k} className="text-xs">
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-5">
            <Input
              id="connector-target"
              type="text"
              placeholder={meta.placeholder}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="h-10 bg-[#090A0F] border-white/[0.08] text-xs"
            />
          </div>
        </div>

        {type === ConnectorType.GITHUB && (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-4">
              <Select
                value={githubMode}
                onValueChange={(v) => setGithubMode(v as 'docs' | 'code' | 'all')}
              >
                <SelectTrigger
                  className="h-10 bg-[#090A0F] border-white/[0.08] text-xs text-zinc-100 rounded-lg"
                  aria-label="GitHub content mode"
                >
                  <SelectValue>
                    {githubMode === 'docs'
                      ? 'Docs Only (.md, .mdx, .txt)'
                      : githubMode === 'code'
                        ? 'Source Code Only'
                        : 'Docs + Source Code'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="bg-[#151823] border-white/[0.08] text-zinc-100">
                  <SelectItem value="docs" className="text-xs">
                    Docs Only (.md, .mdx, .txt)
                  </SelectItem>
                  <SelectItem value="code" className="text-xs">
                    Source Code Only
                  </SelectItem>
                  <SelectItem value="all" className="text-xs">
                    Docs + Source Code
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-3">
              <Input
                id="github-branch"
                type="text"
                placeholder="Branch (e.g. main)"
                value={githubBranch}
                onChange={(e) => setGithubBranch(e.target.value)}
                className="h-10 bg-[#090A0F] border-white/[0.08] text-xs font-mono"
              />
            </div>
            <div className="sm:col-span-5">
              <Input
                id="github-include-paths"
                type="text"
                placeholder="Optional include paths (e.g. src/, packages/)"
                value={githubIncludePaths}
                onChange={(e) => setGithubIncludePaths(e.target.value)}
                className="h-10 bg-[#090A0F] border-white/[0.08] text-xs font-mono"
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
          {(type === ConnectorType.NOTION ||
            type === ConnectorType.GOOGLE_DRIVE ||
            type === ConnectorType.GITHUB) && (
            <div className="w-full sm:w-64">
              <PasswordInput
                id="connector-token"
                autoComplete="off"
                placeholder={
                  type === ConnectorType.GITHUB
                    ? 'GitHub token (optional private repo)'
                    : 'Access token (optional override)'
                }
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                className="h-10 bg-[#090A0F] border-white/[0.08] text-xs font-mono"
              />
            </div>
          )}
          <Input
            id="connector-cron"
            type="text"
            placeholder="Optional cron schedule (e.g. 0 */6 * * *)"
            value={cron}
            onChange={(e) => setCron(e.target.value)}
            className="flex-1 h-10 bg-[#090A0F] border-white/[0.08] text-xs font-mono"
          />
          <Button
            type="submit"
            variant="default"
            size="default"
            className="h-10 px-4 shrink-0"
            disabled={!selectedKbId || !name.trim() || !target.trim()}
          >
            Add &amp; Sync
          </Button>
        </div>
        <p className="text-[11px] text-zinc-500">{meta.hint}</p>
      </form>

      <div className="divide-y divide-white/[0.05]">
        {connectors.length === 0 ? (
          <EmptyState
            icon={Globe}
            title="No data connectors"
            description="No automated connectors configured for this Knowledge Base yet."
            className="py-8"
          />
        ) : (
          connectors.map((c) => (
            <div
              key={c.id}
              className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div className="min-w-0 space-y-1">
                <div className="font-medium text-white flex flex-wrap items-center gap-2">
                  <span>{c.name}</span>
                  <Badge
                    variant="secondary"
                    size="sm"
                    className="text-[11px] font-mono px-2 py-0.5 rounded bg-white/[0.06] text-zinc-300"
                  >
                    {c.type}
                  </Badge>
                  <Badge
                    variant={
                      c.status === 'FAILED'
                        ? 'destructive'
                        : c.status === 'SYNCING' || c.status === 'QUEUED'
                          ? 'warning'
                          : 'success'
                    }
                    size="sm"
                    className="text-[11px] font-mono px-2 py-0.5 rounded border-0"
                  >
                    {c.status}
                  </Badge>
                </div>
                <div className="text-[11px] font-mono text-zinc-500 truncate">
                  {String(c.config.url ?? c.config.repo ?? c.config.pageId ?? c.config.folderId ?? '')}{' '}
                  · {c.documentCount ?? 0} docs
                </div>
                {c.lastError && <div className="text-xs text-rose-400">{c.lastError}</div>}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => void onSyncConnector(c.id)}
                  className="h-9 w-9 text-zinc-400 hover:text-white hover:bg-white/[0.06]"
                  title="Sync now"
                  aria-label={`Sync ${c.name}`}
                >
                  <RefreshCw className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => void onDeleteConnector(c.id)}
                  className="h-9 w-9 text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10"
                  title="Delete connector"
                  aria-label={`Delete ${c.name}`}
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

