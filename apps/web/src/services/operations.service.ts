import type {
  AuditLogDTO,
  LLMProviderType,
  PaginatedResult,
  WorkspaceProviderConfigDTO,
} from '@knowly/shared';
import { apiClient, getAxiosStatus } from './http/axios-client';

export interface VaultProviderStatusResponse {
  configured: boolean;
  config: WorkspaceProviderConfigDTO | null;
  forbidden?: boolean;
}

export interface AuditLogsResult extends PaginatedResult<AuditLogDTO> {
  forbidden?: boolean;
}

export interface QueueFailedJobDTO {
  id: string;
  name: string;
  attemptsMade: number;
  failedReason?: string;
  stacktrace?: string[];
  data: {
    documentId?: string;
    connectorId?: string;
    knowledgeBaseId?: string;
  };
  timestamp?: number;
}

export interface QueueStatusSummaryDTO {
  queue: string;
  counts: {
    waiting: number;
    active: number;
    completed: number;
    failed: number;
    delayed: number;
  };
  failedJobs: QueueFailedJobDTO[];
}

export async function fetchVaultConfig(): Promise<VaultProviderStatusResponse> {
  try {
    const { data } = await apiClient.get<VaultProviderStatusResponse>('/vault/provider');
    return data;
  } catch (err) {
    return {
      configured: false,
      config: null,
      forbidden: getAxiosStatus(err) === 403,
    };
  }
}

export async function upsertVaultConfig(payload: {
  provider: LLMProviderType;
  apiKey?: string;
  model?: string;
  baseURL?: string;
  monthlyBudgetUsd?: number;
}): Promise<WorkspaceProviderConfigDTO | null> {
  try {
    const { data } = await apiClient.put<WorkspaceProviderConfigDTO>(
      '/vault/provider',
      payload,
    );
    return data;
  } catch {
    return null;
  }
}

export async function deleteVaultConfig(): Promise<boolean> {
  try {
    await apiClient.delete('/vault/provider');
    return true;
  } catch {
    return false;
  }
}

export async function fetchAuditLogs(params?: {
  page?: number;
  limit?: number;
  action?: string;
  resourceType?: string;
}): Promise<AuditLogsResult> {
  try {
    const { data } = await apiClient.get<AuditLogsResult>('/audit-logs', {
      params: {
        ...(params?.page ? { page: params.page } : {}),
        ...(params?.limit ? { limit: params.limit } : {}),
        ...(params?.action ? { action: params.action } : {}),
        ...(params?.resourceType ? { resourceType: params.resourceType } : {}),
      },
    });
    return data;
  } catch (err) {
    return {
      items: [],
      total: 0,
      page: 1,
      limit: 25,
      totalPages: 0,
      forbidden: getAxiosStatus(err) === 403,
    };
  }
}

export async function fetchQueueStatus(): Promise<{
  queues: QueueStatusSummaryDTO[];
  forbidden?: boolean;
}> {
  try {
    const { data } = await apiClient.get<{ queues: QueueStatusSummaryDTO[] }>(
      '/queues/status',
    );
    return data;
  } catch (err) {
    return { queues: [], forbidden: getAxiosStatus(err) === 403 };
  }
}

export async function retryFailedQueueJobs(
  queue?: string,
): Promise<{ retriedCount: number; queues: string[] } | null> {
  try {
    const { data } = await apiClient.post<{ retriedCount: number; queues: string[] }>(
      '/queues/retry-failed',
      null,
      { params: queue ? { queue } : undefined },
    );
    return data;
  } catch {
    return null;
  }
}

