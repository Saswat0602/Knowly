'use client';

import * as React from 'react';
import type { KnowledgeBaseDTO } from '@knowly/shared';
import { Globe, KeyRound, Plug } from 'lucide-react';
import { useIntegrations } from '@/hooks/use-integrations';
import { AppShell } from '@/components/layout/app-shell';
import { ApiKeysTab } from './api-keys-tab';
import { McpServersTab } from './mcp-servers-tab';
import { ConnectorsTab } from './connectors-tab';

interface IntegrationsWorkspaceProps {
  initialKbs: KnowledgeBaseDTO[];
}

type IntegrationTab = 'keys' | 'mcp' | 'connectors';

/**
 * Dedicated Integrations workspace orchestrating API Keys, Knowly MCP Server,
 * External MCP tool servers, and Web/GitHub/Notion/Google Drive connectors.
 */
export function IntegrationsWorkspace({ initialKbs }: IntegrationsWorkspaceProps) {
  const [tab, setTab] = React.useState<IntegrationTab>('keys');
  const {
    kbs,
    selectedKbId,
    setSelectedKbId,
    apiKeys,
    createdRawKey,
    mcpList,
    connectors,
    reloadKbsAndAll,
    addApiKey,
    removeApiKey,
    addMcpServer,
    flipMcpServer,
    resyncMcpServer,
    removeMcpServer,
    addConnector,
    syncConnectorNow,
    removeConnector,
  } = useIntegrations(initialKbs);

  return (
    <AppShell
      title="Integrations"
      subtitle="API keys, Knowly MCP Server endpoint, external MCP tools, and automated connectors"
      onWorkspaceChanged={() => void reloadKbsAndAll()}
    >
      <div className="max-w-5xl mx-auto w-full p-5 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center gap-1.5 bg-white/[0.03] p-1 rounded-xl w-fit">
          {[
            { id: 'keys' as const, label: 'API Keys & MCP Server', icon: KeyRound },
            { id: 'mcp' as const, label: 'External MCP Tools', icon: Plug },
            { id: 'connectors' as const, label: 'Data Connectors', icon: Globe },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`h-9 inline-flex items-center gap-2 px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  active ? 'bg-white/[0.1] text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {tab === 'keys' && (
          <ApiKeysTab
            apiKeys={apiKeys}
            createdRawKey={createdRawKey}
            onCreateKey={addApiKey}
            onRevokeKey={removeApiKey}
          />
        )}

        {tab === 'mcp' && (
          <McpServersTab
            mcpList={mcpList}
            onConnect={addMcpServer}
            onToggle={flipMcpServer}
            onSync={resyncMcpServer}
            onDelete={removeMcpServer}
          />
        )}

        {tab === 'connectors' && (
          <ConnectorsTab
            kbs={kbs}
            selectedKbId={selectedKbId}
            connectors={connectors}
            onSelectKb={setSelectedKbId}
            onAddConnector={addConnector}
            onSyncConnector={syncConnectorNow}
            onDeleteConnector={removeConnector}
          />
        )}
      </div>
    </AppShell>
  );
}
