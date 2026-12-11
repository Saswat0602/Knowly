import type {
  ApiKeyDTO,
  ConnectorType,
  CreateApiKeyResponseDTO,
  DataConnectorDTO,
  McpServerConnectionDTO,
} from '@knowly/shared';
import { apiClient } from './http/axios-client';

export async function fetchApiKeys(): Promise<ApiKeyDTO[]> {
  try {
    const { data } = await apiClient.get<ApiKeyDTO[]>('/auth/api-keys');
    return data;
  } catch {
    return [];
  }
}

export async function createApiKey(
  name: string,
): Promise<CreateApiKeyResponseDTO | null> {
  try {
    const { data } = await apiClient.post<CreateApiKeyResponseDTO>('/auth/api-keys', {
      name,
    });
    return data;
  } catch {
    return null;
  }
}

export async function revokeApiKey(id: string): Promise<boolean> {
  try {
    await apiClient.delete(`/auth/api-keys/${id}`);
    return true;
  } catch {
    return false;
  }
}

export async function fetchMcpConnections(): Promise<McpServerConnectionDTO[]> {
  try {
    const { data } = await apiClient.get<McpServerConnectionDTO[]>('/mcp/connections');
    return data;
  } catch {
    return [];
  }
}

export async function createMcpConnection(payload: {
  name: string;
  url: string;
  transportType?: 'streamable_http' | 'sse';
  headers?: Record<string, string>;
}): Promise<McpServerConnectionDTO | null> {
  try {
    const { data } = await apiClient.post<McpServerConnectionDTO>(
      '/mcp/connections',
      payload,
    );
    return data;
  } catch {
    return null;
  }
}

export async function syncMcpConnection(
  id: string,
): Promise<McpServerConnectionDTO | null> {
  try {
    const { data } = await apiClient.post<McpServerConnectionDTO>(
      `/mcp/connections/${id}/sync`,
    );
    return data;
  } catch {
    return null;
  }
}

export async function toggleMcpConnection(
  id: string,
  enabled: boolean,
): Promise<McpServerConnectionDTO | null> {
  try {
    const { data } = await apiClient.patch<McpServerConnectionDTO>(
      `/mcp/connections/${id}`,
      { enabled },
    );
    return data;
  } catch {
    return null;
  }
}

export async function deleteMcpConnection(id: string): Promise<boolean> {
  try {
    await apiClient.delete(`/mcp/connections/${id}`);
    return true;
  } catch {
    return false;
  }
}

export async function fetchConnectors(kbId: string): Promise<DataConnectorDTO[]> {
  try {
    const { data } = await apiClient.get<DataConnectorDTO[]>('/connectors', {
      params: { knowledgeBaseId: kbId },
    });
    return data;
  } catch {
    return [];
  }
}

export async function createConnector(payload: {
  knowledgeBaseId: string;
  name: string;
  type: ConnectorType;
  config: Record<string, unknown>;
  syncCron?: string;
}): Promise<DataConnectorDTO | null> {
  try {
    const { data } = await apiClient.post<DataConnectorDTO>('/connectors', payload);
    return data;
  } catch {
    return null;
  }
}

export async function triggerConnectorSync(
  id: string,
): Promise<DataConnectorDTO | null> {
  try {
    const { data } = await apiClient.post<DataConnectorDTO>(`/connectors/${id}/sync`);
    return data;
  } catch {
    return null;
  }
}

export async function deleteConnector(id: string): Promise<boolean> {
  try {
    await apiClient.delete(`/connectors/${id}`);
    return true;
  } catch {
    return false;
  }
}

