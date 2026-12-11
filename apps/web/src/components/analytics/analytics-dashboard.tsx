'use client';

import * as React from 'react';
import Link from 'next/link';
import type { KnowledgeBaseDTO, UsageSummaryDTO, UsageTimeseriesDTO } from '@knowly/shared';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'oryn-ui/select';
import { Activity, ArrowLeft, Coins, Cpu, Gauge, MessageSquare } from 'lucide-react';
import { fetchUsageSummary, fetchUsageTimeseries } from '@/lib/api-client';
import { KnowlyLogo } from '../studio/knowly-logo';

interface AnalyticsDashboardProps {
  initialKbs: KnowledgeBaseDTO[];
  initialSummary: UsageSummaryDTO | null;
  initialTimeseries: UsageTimeseriesDTO | null;
}

/**
 * Interactive telemetry dashboard displaying token volume, estimated USD spend,
 * model breakdown, and p50/p95 RAG pipeline stage latency percentiles.
 */
export function AnalyticsDashboard({
  initialKbs,
  initialSummary,
  initialTimeseries,
}: AnalyticsDashboardProps) {
  const [selectedKbId, setSelectedKbId] = React.useState<string>('all');
  const [windowDays, setWindowDays] = React.useState<string>('30');
  const [summary, setSummary] = React.useState<UsageSummaryDTO | null>(initialSummary);
  const [timeseries, setTimeseries] = React.useState<UsageTimeseriesDTO | null>(initialTimeseries);
  const [isLoading, setIsLoading] = React.useState(false);

  const refreshTelemetry = React.useCallback(async (kbVal: string, daysVal: string) => {
    setIsLoading(true);
    try {
      const kbFilter = kbVal === 'all' ? undefined : kbVal;
      const daysNum = Number(daysVal) || 30;
      const [nextSummary, nextSeries] = await Promise.all([
        fetchUsageSummary(kbFilter),
        fetchUsageTimeseries(kbFilter, daysNum),
      ]);
      setSummary(nextSummary);
      setTimeseries(nextSeries);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleKbChange = (val: string) => {
    setSelectedKbId(val);
    void refreshTelemetry(val, windowDays);
  };

  const handleWindowChange = (val: string) => {
    setWindowDays(val);
    void refreshTelemetry(selectedKbId, val);
  };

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

  return (
    <div className="min-h-screen bg-[#090A0F] text-zinc-100 flex flex-col">
      <header className="h-12 px-5 border-b border-white/[0.06] bg-[#0B0C11] flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Studio</span>
          </Link>
          <span className="text-zinc-700">/</span>
          <div className="flex items-center gap-2">
            <KnowlyLogo className="h-5 w-5" />
            <h1 className="text-sm font-semibold text-white">Usage &amp; Latency Analytics</h1>
          </div>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <Link href="/evaluations" className="text-zinc-400 hover:text-white transition-colors">
            Evaluations
          </Link>
          <Link href="/docs" className="text-zinc-400 hover:text-white transition-colors">
            Docs
          </Link>
        </div>
      </header>

      <div className="flex-1 max-w-[1360px] w-full mx-auto p-5 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">Workspace Telemetry</h2>
            <p className="text-xs text-zinc-400">
              Token consumption, USD spend estimates, model usage, and RAG pipeline percentiles.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <Select value={selectedKbId} onValueChange={handleKbChange}>
              <SelectTrigger className="h-8 w-52 bg-[#0B0C11] border-zinc-800 text-xs text-zinc-100">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-[#12151E] border-zinc-800 text-zinc-100">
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

            <Select value={windowDays} onValueChange={handleWindowChange}>
              <SelectTrigger className="h-8 w-28 bg-[#0B0C11] border-zinc-800 text-xs text-zinc-100">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-[#12151E] border-zinc-800 text-zinc-100">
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
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className={`grid grid-cols-2 lg:grid-cols-4 gap-3.5 ${isLoading ? 'opacity-60' : ''}`}>
          <div className="p-4 rounded-xl bg-[#0B0C11] border border-white/[0.06] space-y-1">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Assistant Turns</span>
              <MessageSquare className="h-3.5 w-3.5 text-zinc-500" />
            </div>
            <div className="text-xl font-semibold font-mono text-white">
              {(summary?.totalMessages ?? 0).toLocaleString()}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#0B0C11] border border-white/[0.06] space-y-1">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Total Tokens</span>
              <Cpu className="h-3.5 w-3.5 text-zinc-500" />
            </div>
            <div className="text-xl font-semibold font-mono text-white">
              {(summary?.totalTokens ?? 0).toLocaleString()}
            </div>
            <div className="text-[11px] font-mono text-zinc-500">
              {(summary?.promptTokens ?? 0).toLocaleString()} in ·{' '}
              {(summary?.completionTokens ?? 0).toLocaleString()} out
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#0B0C11] border border-white/[0.06] space-y-1">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Estimated Spend</span>
              <Coins className="h-3.5 w-3.5 text-amber-400/80" />
            </div>
            <div className="text-xl font-semibold font-mono text-white">
              ${(summary?.estimatedCostUsd ?? 0).toFixed(4)}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#0B0C11] border border-white/[0.06] space-y-1">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Avg Groundedness</span>
              <Gauge className="h-3.5 w-3.5 text-emerald-400" />
            </div>
            <div className="text-xl font-semibold font-mono text-white">
              {Math.round((summary?.avgGroundednessScore ?? 0) * 100)}%
            </div>
            <div className="text-[11px] font-mono text-zinc-500">
              Avg latency {summary?.avgLatencyMs ?? 0}ms
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Daily Token Volume Chart */}
          <div className="lg:col-span-7 p-4 rounded-xl bg-[#0B0C11] border border-white/[0.06] space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Activity className="h-3.5 w-3.5 text-emerald-400" />
                <span>Daily Token Volume ({windowDays}d)</span>
              </div>
              <span className="text-[11px] font-mono text-zinc-500">
                {timeseries?.daily.length ?? 0} active day(s)
              </span>
            </div>

            {!timeseries || timeseries.daily.length === 0 ? (
              <div className="h-44 flex items-center justify-center text-xs text-zinc-500">
                No recorded assistant messages in this window yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="h-44 flex items-end gap-2 pt-4">
                  {timeseries.daily.map((bucket) => {
                    const heightPct = Math.max(8, Math.round((bucket.totalTokens / maxDailyTokens) * 100));
                    return (
                      <div
                        key={bucket.date}
                        className="flex-1 flex flex-col items-center gap-1.5 min-w-[20px] h-full justify-end group"
                        title={`${bucket.date}: ${bucket.totalTokens.toLocaleString()} tokens ($${bucket.estimatedCostUsd.toFixed(4)}) across ${bucket.messages} turns`}
                      >
                        <div className="w-full max-w-[36px] flex-1 flex items-end">
                          <div
                            className="w-full rounded-t bg-emerald-500/75 group-hover:bg-emerald-400 transition-colors"
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-mono text-zinc-500 truncate max-w-full">
                          {bucket.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Stage Latency Percentiles */}
          <div className="lg:col-span-5 p-4 rounded-xl bg-[#0B0C11] border border-white/[0.06] space-y-4">
            <div className="text-xs font-semibold text-white">Pipeline Stage Latencies (p50 / p95)</div>
            <div className="space-y-3.5">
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
                    <div className="h-2 rounded-full bg-zinc-900 overflow-hidden relative">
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

        {/* Model Breakdown Table */}
        <div className="p-4 rounded-xl bg-[#0B0C11] border border-white/[0.06] space-y-3">
          <div className="text-xs font-semibold text-white">Model Breakdown</div>
          {!timeseries || timeseries.byModel.length === 0 ? (
            <p className="text-xs text-zinc-500 py-4">No model telemetry recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.06] text-zinc-400">
                    <th className="py-2 pr-4 font-medium">Model</th>
                    <th className="py-2 pr-4 font-medium">Messages</th>
                    <th className="py-2 pr-4 font-medium">Tokens</th>
                    <th className="py-2 pr-4 font-medium">Avg Latency</th>
                    <th className="py-2 font-medium">Est. Spend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04] font-mono">
                  {timeseries.byModel.map((m) => (
                    <tr key={m.modelUsed} className="text-zinc-200">
                      <td className="py-2.5 pr-4 font-sans font-medium">{m.modelUsed}</td>
                      <td className="py-2.5 pr-4">{m.messages.toLocaleString()}</td>
                      <td className="py-2.5 pr-4">{m.totalTokens.toLocaleString()}</td>
                      <td className="py-2.5 pr-4">{m.avgLatencyMs}ms</td>
                      <td className="py-2.5">${m.estimatedCostUsd.toFixed(4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

