'use client';

import * as React from 'react';
import { Button } from 'oryn-ui/button';
import { Card } from 'oryn-ui/card';
import { RefreshCw, RotateCcw } from 'lucide-react';
import type { QueueStatusSummaryDTO } from '@/services/operations.service';

interface QueueMonitorTabProps {
  queues: QueueStatusSummaryDTO[];
  isLoading: boolean;
  isRetrying: boolean;
  onRefresh: () => void;
  onRetryFailed: (queueName?: string) => Promise<{ retriedCount: number } | null>;
  onToast: (message: string) => void;
}

/** Org-scoped BullMQ worker queue counts and failed job DLQ inspector. */
export function QueueMonitorTab({
  queues,
  isLoading,
  isRetrying,
  onRefresh,
  onRetryFailed,
  onToast,
}: QueueMonitorTabProps) {
  const handleRetry = async (queueName?: string) => {
    const res = await onRetryFailed(queueName);
    if (res) {
      onToast(`Re-queued ${res.retriedCount} failed job(s)`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">
            BullMQ Worker &amp; Dead-Letter Queues
          </h2>
          <p className="text-xs text-zinc-400">
            Live org-scoped counts for document ingestion and connector synchronization.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="default"
            className="h-9 bg-white/[0.06] border-0"
            onClick={onRefresh}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
          <Button
            type="button"
            variant="default"
            size="default"
            className="h-9"
            loading={isRetrying}
            disabled={queues.every((q) => q.counts.failed === 0)}
            onClick={() => void handleRetry()}
          >
            {!isRetrying && <RotateCcw className="h-3.5 w-3.5" />}
            <span>{isRetrying ? 'Retrying...' : 'Retry All Failed'}</span>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {queues.map((q) => (
          <Card
            key={q.queue}
            className="rounded-2xl border-white/[0.06] bg-[#10131C] p-5 space-y-4 shadow-none"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold font-mono text-white">{q.queue}</span>
              {q.counts.failed > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs text-amber-300 bg-amber-500/12 hover:bg-amber-500/20"
                  onClick={() => void handleRetry(q.queue)}
                >
                  Retry ({q.counts.failed})
                </Button>
              )}
            </div>

            <div className="grid grid-cols-4 gap-2 text-center">
              {[
                { label: 'Waiting', val: q.counts.waiting, cls: 'text-zinc-200' },
                { label: 'Active', val: q.counts.active, cls: 'text-sky-300' },
                { label: 'Done', val: q.counts.completed, cls: 'text-emerald-300' },
                {
                  label: 'Failed',
                  val: q.counts.failed,
                  cls: q.counts.failed > 0 ? 'text-rose-400' : 'text-zinc-400',
                },
              ].map((stat) => (
                <div key={stat.label} className="rounded-xl bg-[#090A0F] py-2.5 px-2">
                  <div className={`text-base font-semibold font-mono ${stat.cls}`}>{stat.val}</div>
                  <div className="text-[11px] text-zinc-500 mt-0.5">{stat.label}</div>
                </div>
              ))}
            </div>

            {q.failedJobs.length > 0 && (
              <div className="space-y-2 pt-1">
                <div className="text-xs font-medium text-zinc-400">Latest Failed Jobs</div>
                <div className="divide-y divide-white/[0.05] rounded-xl bg-[#090A0F] px-3">
                  {q.failedJobs.slice(0, 5).map((job) => (
                    <div key={job.id} className="py-2.5 text-xs space-y-0.5">
                      <div className="flex items-center justify-between text-zinc-300 font-mono">
                        <span>
                          #{job.id} · {job.name}
                        </span>
                        <span className="text-zinc-500">attempts: {job.attemptsMade}</span>
                      </div>
                      {job.failedReason && (
                        <div className="text-rose-400 text-[11px] truncate">{job.failedReason}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}

