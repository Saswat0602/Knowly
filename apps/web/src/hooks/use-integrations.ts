'use client';

import * as React from 'react';
import {
  ApiKeyDTO,
  ConnectorType,
  DataConnectorDTO,
  KnowledgeBaseDTO,
  McpServerConnectionDTO,
} from '@knowly/shared';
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
} from '@/services/integrations.service';
import { fetchKnowledgeBases } from '@/services/knowledge-base.service';

/** Manages API Keys, External MCP connections, and Data Connectors state via services. */
export function useIntegrations(initialKbs: KnowledgeBaseDTO[]) {
  const [kbs, setKbs] = React.useState<KnowledgeBaseDTO[]>(initialKbs);
  const [selectedKbId, setSelectedKbId] = React.useState<string>(initialKbs[0]?.id || '');

  const [apiKeys, setApiKeys] = React.useState<ApiKeyDTO[]>([]);
  const [createdRawKey, setCreatedRawKey] = React.useState<string | null>(null);
  const [mcpList, setMcpList] = React.useState<McpServerConnectionDTO[]>([]);
  const [connectors, setConnectors] = React.useState<DataConnectorDTO[]>([]);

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
    void loadAll();
  }, [loadAll]);

  const reloadKbsAndAll = React.useCallback(async () => {
    const nextKbs = await fetchKnowledgeBases();
    setKbs(nextKbs);
    setSelectedKbId(nextKbs[0]?.id || '');
  }, []);

  const addApiKey = React.useCallback(async (name: string) => {
    const res = await createApiKey(name.trim());
    if (res) {
      setCreatedRawKey(res.rawKey);
      setApiKeys((prev) => [res.apiKey, ...prev]);
    }
    return res;
  }, []);

  const removeApiKey = React.useCallback(
    async (id: string) => {
      if (await revokeApiKey(id)) await loadAll();
    },
    [loadAll],
  );

  const addMcpServer = React.useCallback(
    async (payload: { name: string; url: string; transportType: 'streamable_http' | 'sse' }) => {
      const created = await createMcpConnection(payload);
      if (created) setMcpList((prev) => [created, ...prev]);
      return created;
    },
    [],
  );

  const flipMcpServer = React.useCallback(
    async (id: string, enabled: boolean) => {
      await toggleMcpConnection(id, enabled);
      await loadAll();
    },
    [loadAll],
  );

  const resyncMcpServer = React.useCallback(
    async (id: string) => {
      await syncMcpConnection(id);
      await loadAll();
    },
    [loadAll],
  );

  const removeMcpServer = React.useCallback(
    async (id: string) => {
      await deleteMcpConnection(id);
      await loadAll();
    },
    [loadAll],
  );

  const addConnector = React.useCallback(
    async (payload: {
      name: string;
      type: ConnectorType;
      config: Record<string, unknown>;
      syncCron?: string;
    }) => {
      if (!selectedKbId) return null;
      const created = await createConnector({ knowledgeBaseId: selectedKbId, ...payload });
      if (created) setConnectors((prev) => [created, ...prev]);
      return created;
    },
    [selectedKbId],
  );

  const syncConnectorNow = React.useCallback(
    async (id: string) => {
      await triggerConnectorSync(id);
      await loadAll();
    },
    [loadAll],
  );

  const removeConnector = React.useCallback(
    async (id: string) => {
      await deleteConnector(id);
      await loadAll();
    },
    [loadAll],
  );

  return {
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
  };
}

