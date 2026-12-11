'use client';

import * as React from 'react';
import type { AuditLogDTO } from '@knowly/shared';
import { Button, Input } from '@knowly/ui';
import { RefreshCw } from 'lucide-react';

const UTC_DATETIME_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
  timeZone: 'UTC',
});

function formatUtcTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${UTC_DATETIME_FORMATTER.format(date)} UTC`;
}

interface AuditLogsTabProps {
  logs: AuditLogDTO[];
  isLoading: boolean;
  actionFilter: string;
  onChangeFilter: (val: string) => void;
  onApplyFilter: () => void;
}

/** Immutable compliance audit trail table with action filter. */
export function AuditLogsTab({
  logs,
  isLoading,
  actionFilter,
  onChangeFilter,
  onApplyFilter,
}: AuditLogsTabProps) {
  return (
    <div className="rounded-2xl bg-[#10131C] p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Immutable Audit Log</h2>
          <p className="text-xs text-zinc-400">
            Compliance event stream recorded across workspace mutations and queries.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            id="audit-action-filter"
            placeholder="Filter by action (e.g. evaluation.run)"
            value={actionFilter}
            onChange={(e) => onChangeFilter(e.target.value)}
            className="w-60 h-9 bg-[#090A0F]"
          />
          <Button
            type="button"
            variant="secondary"
            size="md"
            className="h-9 bg-white/[0.06] border-0"
            onClick={onApplyFilter}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Apply</span>
          </Button>
        </div>
      </div>

      {logs.length === 0 ? (
        <p className="text-xs text-zinc-500 py-8 text-center">
          No audit events matched the filter.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.06] text-zinc-400">
                <th className="py-2.5 pr-4 font-medium">Action</th>
                <th className="py-2.5 pr-4 font-medium">Actor</th>
                <th className="py-2.5 pr-4 font-medium">Resource</th>
                <th className="py-2.5 font-medium">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {logs.map((log) => (
                <tr key={log.id} className="text-zinc-200 hover:bg-white/[0.02]">
                  <td className="py-3 pr-4 font-mono text-emerald-300">{log.action}</td>
                  <td className="py-3 pr-4 font-mono text-zinc-400">{log.actorType}</td>
                  <td className="py-3 pr-4 font-mono text-zinc-300">
                    {log.resourceType}
                    {log.resourceId ? ` · ${log.resourceId.slice(0, 8)}...` : ''}
                  </td>
                  <td className="py-3 font-mono text-zinc-500">
                    {formatUtcTimestamp(log.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

