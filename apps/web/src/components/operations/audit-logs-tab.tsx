'use client';

import * as React from 'react';
import type { AuditLogDTO } from '@knowly/shared';
import { Button } from 'oryn-ui/button';
import { Card } from 'oryn-ui/card';
import { EmptyState } from 'oryn-ui/empty-state';
import { Input } from 'oryn-ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from 'oryn-ui/table';
import { RefreshCw, ScrollText } from 'lucide-react';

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
    <Card className="rounded-2xl border-white/[0.06] bg-[#10131C] p-6 space-y-4 shadow-none">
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
            fullWidth={false}
            className="w-60 h-9 bg-[#090A0F] border-white/[0.08] text-xs"
          />
          <Button
            type="button"
            variant="secondary"
            size="default"
            className="h-9 bg-white/[0.06] border-0"
            onClick={onApplyFilter}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Apply</span>
          </Button>
        </div>
      </div>

      {logs.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="No audit events"
          description="No audit events matched the filter."
          className="py-8"
        />
      ) : (
        <Table className="border-white/[0.06]">
          <TableHeader className="bg-transparent border-white/[0.06]">
            <TableRow className="border-white/[0.06] hover:bg-transparent">
              <TableHead className="h-9 px-0 pr-4 normal-case tracking-normal font-medium text-zinc-400">
                Action
              </TableHead>
              <TableHead className="h-9 px-0 pr-4 normal-case tracking-normal font-medium text-zinc-400">
                Actor
              </TableHead>
              <TableHead className="h-9 px-0 pr-4 normal-case tracking-normal font-medium text-zinc-400">
                Resource
              </TableHead>
              <TableHead className="h-9 px-0 normal-case tracking-normal font-medium text-zinc-400">
                Timestamp
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-white/[0.04]">
            {logs.map((log) => (
              <TableRow
                key={log.id}
                className="border-white/[0.04] text-zinc-200 hover:bg-white/[0.02]"
              >
                <TableCell className="py-3 px-0 pr-4 font-mono text-xs text-emerald-300">
                  {log.action}
                </TableCell>
                <TableCell className="py-3 px-0 pr-4 font-mono text-xs text-zinc-400">
                  {log.actorType}
                </TableCell>
                <TableCell className="py-3 px-0 pr-4 font-mono text-xs text-zinc-300">
                  {log.resourceType}
                  {log.resourceId ? ` · ${log.resourceId.slice(0, 8)}...` : ''}
                </TableCell>
                <TableCell className="py-3 px-0 font-mono text-xs text-zinc-500">
                  {formatUtcTimestamp(log.createdAt)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}

