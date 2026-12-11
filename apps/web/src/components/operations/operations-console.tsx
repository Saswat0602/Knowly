'use client';

import * as React from 'react';
import { Activity, CheckCircle2, KeyRound, ScrollText, ShieldAlert } from 'lucide-react';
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
  const [toastMessage, setToastMessage] = React.useState<string | null>(null);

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
    setToastMessage(message);
    setTimeout(() => setToastMessage(null), 3000);
  }, []);

  return (
    <>
      <AppShell
        title="Operations"
        subtitle="Encrypted workspace key vault, monthly spend caps, BullMQ queues, and audit logs"
        onWorkspaceChanged={() => void reloadAll(actionFilter)}
      >
        <div className="max-w-5xl mx-auto w-full p-5 sm:p-8 space-y-6">
          {isForbidden ? (
            <div className="rounded-2xl bg-[#10131C] p-6 flex items-start gap-3 text-sm text-zinc-300">
              <ShieldAlert className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">Admin Access Required</div>
                <p className="text-xs text-zinc-400 mt-1">
                  Key Vault, Queue Monitor, and Audit Logs are restricted to workspace{' '}
                  <span className="font-mono text-zinc-200">OWNER</span> and{' '}
                  <span className="font-mono text-zinc-200">ADMIN</span> roles.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-1.5 bg-white/[0.03] p-1 rounded-xl w-fit">
                {[
                  { id: 'vault' as const, label: 'Key Vault & Budget', icon: KeyRound },
                  { id: 'queues' as const, label: 'Queue Monitor', icon: Activity },
                  { id: 'audit' as const, label: `Audit Logs (${auditTotal})`, icon: ScrollText },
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

              {tab === 'vault' && (
                <VaultSettingsTab
                  vaultConfig={vaultConfig}
                  isSaving={isSavingVault}
                  onSave={saveVault}
                  onClear={clearVault}
                  onToast={showToast}
                />
              )}

              {tab === 'queues' && (
                <QueueMonitorTab
                  queues={queues}
                  isLoading={isLoadingQueues}
                  isRetrying={isRetryingQueues}
                  onRefresh={() => void loadQueues()}
                  onRetryFailed={retryFailed}
                  onToast={showToast}
                />
              )}

              {tab === 'audit' && (
                <AuditLogsTab
                  logs={auditLogs}
                  isLoading={isLoadingAudit}
                  actionFilter={actionFilter}
                  onChangeFilter={setActionFilter}
                  onApplyFilter={() => void loadAuditLogs(actionFilter)}
                />
              )}
            </>
          )}
        </div>
      </AppShell>

      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#151823] text-xs text-white shadow-2xl ring-1 ring-white/[0.1]">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}
    </>
  );
}
