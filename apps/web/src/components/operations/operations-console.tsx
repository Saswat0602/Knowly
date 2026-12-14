'use client';

import * as React from 'react';
import { Alert } from 'oryn-ui/alert';
import { toast } from 'oryn-ui/sonner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from 'oryn-ui/tabs';
import { Activity, KeyRound, ScrollText, ShieldAlert } from 'lucide-react';
import { useOperations } from '@/hooks/use-operations';
import { AppShell } from '@/components/layout/app-shell';
import { VaultSettingsTab } from './vault-settings-tab';
import { QueueMonitorTab } from './queue-monitor-tab';
import { AuditLogsTab } from './audit-logs-tab';

type OperationsTab = 'vault' | 'queues' | 'audit';

/**
 * Enterprise admin console composing encrypted Key Vault,
 * BullMQ queue monitor, and immutable Audit Log views via useOperations hook.
 */
export function OperationsConsole() {
  const [tab, setTab] = React.useState<OperationsTab>('vault');
  const [actionFilter, setActionFilter] = React.useState('');

  const {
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
  } = useOperations();

  const showToast = React.useCallback((message: string) => {
    toast.success(message);
  }, []);

  return (
    <AppShell
      title="Operations"
      subtitle="Encrypted workspace key vault, monthly spend caps, BullMQ queues, and audit logs"
      onWorkspaceChanged={() => void reloadAll(actionFilter)}
    >
      <div className="max-w-5xl mx-auto w-full p-5 sm:p-8 space-y-6">
        {isForbidden ? (
          <Alert
            variant="warning"
            title="Admin Access Required"
            icon={<ShieldAlert className="h-5 w-5 text-amber-400 shrink-0" />}
            className="rounded-2xl bg-[#10131C] border-amber-500/20 p-6 text-zinc-300"
          >
            <p className="text-xs text-zinc-400 mt-1">
              Key Vault, Queue Monitor, and Audit Logs are restricted to workspace{' '}
              <span className="font-mono text-zinc-200">OWNER</span> and{' '}
              <span className="font-mono text-zinc-200">ADMIN</span> roles.
            </p>
          </Alert>
        ) : (
          <Tabs value={tab} onValueChange={(v) => setTab(v as OperationsTab)}>
            <TabsList className="h-auto flex-wrap gap-1.5 bg-white/[0.03] p-1 rounded-xl w-fit">
              <TabsTrigger
                value="vault"
                className="h-9 gap-2 px-3.5 rounded-lg text-xs font-medium data-[state=active]:bg-white/[0.1] data-[state=active]:text-white"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Key Vault &amp; Budget</span>
              </TabsTrigger>
              <TabsTrigger
                value="queues"
                className="h-9 gap-2 px-3.5 rounded-lg text-xs font-medium data-[state=active]:bg-white/[0.1] data-[state=active]:text-white"
              >
                <Activity className="h-3.5 w-3.5" />
                <span>Queue Monitor</span>
              </TabsTrigger>
              <TabsTrigger
                value="audit"
                className="h-9 gap-2 px-3.5 rounded-lg text-xs font-medium data-[state=active]:bg-white/[0.1] data-[state=active]:text-white"
              >
                <ScrollText className="h-3.5 w-3.5" />
                <span>Audit Logs ({auditTotal})</span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="vault" className="mt-6">
              <VaultSettingsTab
                vaultConfig={vaultConfig}
                isSaving={isSavingVault}
                onSave={saveVault}
                onClear={clearVault}
                onToast={showToast}
              />
            </TabsContent>

            <TabsContent value="queues" className="mt-6">
              <QueueMonitorTab
                queues={queues}
                isLoading={isLoadingQueues}
                isRetrying={isRetryingQueues}
                onRefresh={() => void loadQueues()}
                onRetryFailed={retryFailed}
                onToast={showToast}
              />
            </TabsContent>

            <TabsContent value="audit" className="mt-6">
              <AuditLogsTab
                logs={auditLogs}
                isLoading={isLoadingAudit}
                actionFilter={actionFilter}
                onChangeFilter={setActionFilter}
                onApplyFilter={() => void loadAuditLogs(actionFilter)}
              />
            </TabsContent>
          </Tabs>
        )}
      </div>
    </AppShell>
  );
}
