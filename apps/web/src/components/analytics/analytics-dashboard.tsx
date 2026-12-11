'use client';

import * as React from 'react';
import type { KnowledgeBaseDTO, UsageSummaryDTO, UsageTimeseriesDTO } from '@knowly/shared';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'oryn-ui/select';
import { Activity, Coins, Cpu, Gauge, MessageSquare } from 'lucide-react';
import { useAnalytics } from '@/hooks/use-analytics';
import { AppShell } from '@/components/layout/app-shell';

interface AnalyticsDashboardProps {
  initialKbs: KnowledgeBaseDTO[];
  initialSummary: UsageSummaryDTO | null;
  initialTimeseries: UsageTimeseriesDTO | null;
}

const WINDOW_LABELS: Record<string, string> = {
  '7': 'Last 7d',
  '30': 'Last 30d',
  '90': 'Last 90d',
};

/**
 * Interactive telemetry dashboard displaying token volume, USD spend,
 * model breakdown, and p50/p95 RAG pipeline stage latency percentiles inside AppShell.
 */
export function AnalyticsDashboard({
  initialKbs,
  initialSummary,
  initialTimeseries,
}: AnalyticsDashboardProps) {
  const {
    selectedKbId,
    windowDays,
    summary,
    timeseries,
    isLoading,
    changeKb,
    changeWindow,
  } = useAnalytics(initialSummary, initialTimeseries);

  const selectedKbLabel =
    selectedKbId === 'all'
      ? 'All Knowledge Bases'
      : initialKbs.find((k) => k.id === selectedKbId)?.name ?? 'All Knowledge Bases';
  const windowLabel = WINDOW_LABELS[windowDays] ?? `Last ${windowDays}d`;

  const maxDailyTokens = Math.max(
    1,
    ...(timeseries?.daily.map((d) => d.totalTokens) ?? [1]),
  );

  const pct = timeseries?.percentiles;
  const stageRows = [
    { label: 'Query Rewrite', pair: pct?.queryRewrite ?? { p50Ms: 0, p95Ms: 0 } },
    { label: 'Hybrid Retrieval', pair: pct?.retrieval ?? { p50Ms: 0, p95Ms: 0 } },
    { label: 'Cross-Encoder Rerank', pair: pct?.rerank ?? { p50Ms: 0, p95Ms: 0 } },
    { label: 'End-to-End Turn', pair: pct?.totalLatency ?? { p50Ms: 0, p95Ms: 0 } },
  ];
  const maxLatencyMs = Math.max(1, ...stageRows.map((r) => r.pair.p95Ms));

  const headerRight = (
    <>
      <Select value={selectedKbId} onValueChange={changeKb}>
        <SelectTrigger
          className="h-9 w-52 bg-white/[0.05] border-0 text-xs text-zinc-100 rounded-lg hover:bg-white/[0.08]"
          aria-label="Filter telemetry by Knowledge Base"
        >
          <SelectValue>{selectedKbLabel}</SelectValue>
        </SelectTrigger>
        <SelectContent className="bg-[#151823] border-white/[0.08] text-zinc-100">
          <SelectItem value="all" className="text-xs">
            All Knowledge Bases
          </SelectItem>
          {initialKbs.map((kb) => (
            <SelectItem key={kb.id} value={kb.id} className="text-xs">
              {kb.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={windowDays} onValueChange={changeWindow}>
        <SelectTrigger
          className="h-9 w-28 bg-white/[0.05] border-0 text-xs text-zinc-100 rounded-lg hover:bg-white/[0.08]"
          aria-label="Telemetry time window"
        >
          <SelectValue>{windowLabel}</SelectValue>
        </SelectTrigger>
        <SelectContent className="bg-[#151823] border-white/[0.08] text-zinc-100">
          <SelectItem value="7" className="text-xs">
            Last 7d
          </SelectItem>
          <SelectItem value="30" className="text-xs">
            Last 30d
          </SelectItem>
          <SelectItem value="90" className="text-xs">
            Last 90d
          </SelectItem>
        </SelectContent>
      </Select>
    </>
  );

  return (
    <AppShell
      title="Analytics"
      subtitle="Token consumption, USD spend estimates, model usage, and RAG pipeline percentiles"
      headerRight={headerRight}
    >
      <div className="max-w-6xl mx-auto w-full p-5 sm:p-8 space-y-6">
        <div
          className={`grid grid-cols-2 lg:grid-cols-4 gap-4 ${isLoading ? 'opacity-60' : ''}`}
        >
          <div className="p-5 rounded-2xl bg-[#10131C] space-y-1.5">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Assistant Turns</span>
              <MessageSquare className="h-4 w-4 text-zinc-500" />
            </div>
            <div className="text-2xl font-semibold font-mono text-white">
              {(summary?.totalMessages ?? 0).toLocaleString('en-US')}
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-[#10131C] space-y-1.5">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Total Tokens</span>
              <Cpu className="h-4 w-4 text-zinc-500" />
            </div>
            <div className="text-2xl font-semibold font-mono text-white">
              {(summary?.totalTokens ?? 0).toLocaleString('en-US')}
            </div>
            <div className="text-xs font-mono text-zinc-500">
              {(summary?.promptTokens ?? 0).toLocaleString('en-US')} in ·{' '}
              {(summary?.completionTokens ?? 0).toLocaleString('en-US')} out
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-[#10131C] space-y-1.5">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Estimated Spend</span>
              <Coins className="h-4 w-4 text-amber-400/80" />
            </div>
            <div className="text-2xl font-semibold font-mono text-white">
              ${(summary?.estimatedCostUsd ?? 0).toFixed(4)}
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-[#10131C] space-y-1.5">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Avg Groundedness</span>
              <Gauge className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="text-2xl font-semibold font-mono text-white">
              {Math.round((summary?.avgGroundednessScore ?? 0) * 100)}%
            </div>
            <div className="text-xs font-mono text-zinc-500">
              Avg latency {summary?.avgLatencyMs ?? 0}ms
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 p-5 rounded-2xl bg-[#10131C] space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Activity className="h-4 w-4 text-emerald-400" />
                <span>Daily Token Volume ({windowDays}d)</span>
              </div>
              <span className="text-xs font-mono text-zinc-500">
                {timeseries?.daily.length ?? 0} active day(s)
              </span>
            </div>

            {!timeseries || timeseries.daily.length === 0 ? (
              <div className="h-44 flex items-center justify-center text-xs text-zinc-500">
                No recorded assistant messages in this window yet.
              </div>
            ) : (
              <div className="h-44 flex items-end gap-2 pt-4">
                {timeseries.daily.map((bucket) => {
                  const heightPct = Math.max(
                    8,
                    Math.round((bucket.totalTokens / maxDailyTokens) * 100),
                  );
                  return (
                    <div
                      key={bucket.date}
                      className="flex-1 flex flex-col items-center gap-1.5 min-w-[20px] h-full justify-end group"
                      title={`${bucket.date}: ${bucket.totalTokens.toLocaleString('en-US')} tokens ($${bucket.estimatedCostUsd.toFixed(4)}) across ${bucket.messages} turns`}
                    >
                      <div className="w-full max-w-[36px] flex-1 flex items-end">
                        <div
                          className="w-full rounded-t bg-emerald-500/75 group-hover:bg-emerald-400 transition-colors"
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-mono text-zinc-500 truncate max-w-full">
                        {bucket.date.slice(5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 p-5 rounded-2xl bg-[#10131C] space-y-4">
            <div className="text-xs font-semibold text-white">
              Pipeline Stage Latencies (p50 / p95)
            </div>
            <div className="space-y-4">
              {stageRows.map((row) => {
                const p50Width = Math.min(100, Math.round((row.pair.p50Ms / maxLatencyMs) * 100));
                const p95Width = Math.min(100, Math.round((row.pair.p95Ms / maxLatencyMs) * 100));
                return (
                  <div key={row.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-300">{row.label}</span>
                      <span className="font-mono text-[11px] text-zinc-400">
                        p50 {row.pair.p50Ms}ms · p95 {row.pair.p95Ms}ms
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#090A0F] overflow-hidden relative">
                      <div
                        className="absolute inset-y-0 left-0 bg-emerald-500/35 rounded-full"
                        style={{ width: `${p95Width}%` }}
                      />
                      <div
                        className="absolute inset-y-0 left-0 bg-emerald-400 rounded-full"
                        style={{ width: `${p50Width}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[#10131C] space-y-3">
          <div className="text-xs font-semibold text-white">Model Breakdown</div>
          {!timeseries || timeseries.byModel.length === 0 ? (
            <p className="text-xs text-zinc-500 py-4">No model telemetry recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.06] text-zinc-400">
                    <th className="py-2.5 pr-4 font-medium">Model</th>
                    <th className="py-2.5 pr-4 font-medium">Messages</th>
                    <th className="py-2.5 pr-4 font-medium">Tokens</th>
                    <th className="py-2.5 pr-4 font-medium">Avg Latency</th>
                    <th className="py-2.5 font-medium">Est. Spend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04] font-mono">
                  {timeseries.byModel.map((m) => (
                    <tr key={m.modelUsed} className="text-zinc-200">
                      <td className="py-3 pr-4 font-sans font-medium">{m.modelUsed}</td>
                      <td className="py-3 pr-4">{m.messages.toLocaleString('en-US')}</td>
                      <td className="py-3 pr-4">{m.totalTokens.toLocaleString('en-US')}</td>
                      <td className="py-3 pr-4">{m.avgLatencyMs}ms</td>
                      <td className="py-3">${m.estimatedCostUsd.toFixed(4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
