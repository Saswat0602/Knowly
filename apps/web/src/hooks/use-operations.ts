'use client';

import * as React from 'react';
import type { AuditLogDTO, LLMProviderType, WorkspaceProviderConfigDTO } from '@knowly/shared';
import {
  deleteVaultConfig,
  fetchAuditLogs,
  fetchQueueStatus,
  fetchVaultConfig,
  QueueStatusSummaryDTO,
  retryFailedQueueJobs,
  upsertVaultConfig,
} from '@/services/operations.service';

/** Manages Enterprise Key Vault, BullMQ DLQ Monitoring, and Immutable Audit Logs. */
export function useOperations() {
  const [isForbidden, setIsForbidden] = React.useState(false);

  const [vaultConfig, setVaultConfig] = React.useState<WorkspaceProviderConfigDTO | null>(null);
  const [isSavingVault, setIsSavingVault] = React.useState(false);

  const [queues, setQueues] = React.useState<QueueStatusSummaryDTO[]>([]);
  const [isLoadingQueues, setIsLoadingQueues] = React.useState(false);
  const [isRetryingQueues, setIsRetryingQueues] = React.useState(false);

  const [auditLogs, setAuditLogs] = React.useState<AuditLogDTO[]>([]);
  const [auditTotal, setAuditTotal] = React.useState(0);
  const [isLoadingAudit, setIsLoadingAudit] = React.useState(false);

  const loadVault = React.useCallback(async () => {
    const res = await fetchVaultConfig();
    if (res.forbidden) {
      setIsForbidden(true);
      return;
    }
    setIsForbidden(false);
    setVaultConfig(res.config);
  }, []);

  const loadQueues = React.useCallback(async () => {
    setIsLoadingQueues(true);
    try {
      const res = await fetchQueueStatus();
      if (res.forbidden) {
        setIsForbidden(true);
        return;
      }
      setQueues(res.queues);
    } finally {
      setIsLoadingQueues(false);
    }
  }, []);

  const loadAuditLogs = React.useCallback(async (action?: string) => {
    setIsLoadingAudit(true);
    try {
      const res = await fetchAuditLogs({
        limit: 30,
        action: action?.trim() || undefined,
      });
      if (res.forbidden) {
        setIsForbidden(true);
        return;
      }
      setAuditLogs(res.items);
      setAuditTotal(res.total);
    } finally {
      setIsLoadingAudit(false);
    }
  }, []);

  const reloadAll = React.useCallback(
    async (actionFilter?: string) => {
      await Promise.all([loadVault(), loadQueues(), loadAuditLogs(actionFilter)]);
    },
    [loadVault, loadQueues, loadAuditLogs],
  );

  React.useEffect(() => {
    void reloadAll();
  }, [reloadAll]);

  const saveVault = React.useCallback(
    async (payload: {
      provider: LLMProviderType;
      apiKey?: string;
      model?: string;
      baseURL?: string;
      monthlyBudgetUsd?: number;
    }) => {
      setIsSavingVault(true);
      try {
        const saved = await upsertVaultConfig(payload);
        if (saved) setVaultConfig(saved);
        return saved;
      } finally {
        setIsSavingVault(false);
      }
    },
    [],
  );

  const clearVault = React.useCallback(async () => {
    const ok = await deleteVaultConfig();
    if (ok) setVaultConfig(null);
    return ok;
  }, []);

  const retryFailed = React.useCallback(
    async (queueName?: string) => {
      setIsRetryingQueues(true);
      try {
        const res = await retryFailedQueueJobs(queueName);
        if (res) await loadQueues();
        return res;
      } finally {
        setIsRetryingQueues(false);
      }
    },
    [loadQueues],
  );

  return {
    isForbidden,
    vaultConfig,
    isSavingVault,
    queues,
    isLoadingQueues,
    isRetryingQueues,
    auditLogs,
    auditTotal,
    isLoadingAudit,
    loadQueues,
    loadAuditLogs,
    reloadAll,
    saveVault,
    clearVault,
    retryFailed,
  };
}

