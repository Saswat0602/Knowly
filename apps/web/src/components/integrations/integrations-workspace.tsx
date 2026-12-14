'use client';

import * as React from 'react';
import type { KnowledgeBaseDTO } from '@knowly/shared';
import { Tabs, TabsContent, TabsList, TabsTrigger } from 'oryn-ui/tabs';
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
        <Tabs value={tab} onValueChange={(v) => setTab(v as IntegrationTab)}>
          <TabsList className="h-auto flex-wrap gap-1.5 bg-white/[0.03] p-1 rounded-xl w-fit">
            <TabsTrigger
              value="keys"
              className="h-9 gap-2 px-3.5 rounded-lg text-xs font-medium data-[state=active]:bg-white/[0.1] data-[state=active]:text-white"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>API Keys &amp; MCP Server</span>
            </TabsTrigger>
            <TabsTrigger
              value="mcp"
              className="h-9 gap-2 px-3.5 rounded-lg text-xs font-medium data-[state=active]:bg-white/[0.1] data-[state=active]:text-white"
            >
              <Plug className="h-3.5 w-3.5" />
              <span>External MCP Tools</span>
            </TabsTrigger>
            <TabsTrigger
              value="connectors"
              className="h-9 gap-2 px-3.5 rounded-lg text-xs font-medium data-[state=active]:bg-white/[0.1] data-[state=active]:text-white"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>Data Connectors</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="keys" className="mt-6">
            <ApiKeysTab
              apiKeys={apiKeys}
              createdRawKey={createdRawKey}
              onCreateKey={addApiKey}
              onRevokeKey={removeApiKey}
            />
          </TabsContent>

          <TabsContent value="mcp" className="mt-6">
            <McpServersTab
              mcpList={mcpList}
              onConnect={addMcpServer}
              onToggle={flipMcpServer}
              onSync={resyncMcpServer}
              onDelete={removeMcpServer}
            />
          </TabsContent>

          <TabsContent value="connectors" className="mt-6">
            <ConnectorsTab
              kbs={kbs}
              selectedKbId={selectedKbId}
              connectors={connectors}
              onSelectKb={setSelectedKbId}
              onAddConnector={addConnector}
              onSyncConnector={syncConnectorNow}
              onDeleteConnector={removeConnector}
            />
          </TabsContent>
        </Tabs>
      </div>
    </AppShell>
  );
}
