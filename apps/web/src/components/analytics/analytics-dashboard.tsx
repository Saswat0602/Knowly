'use client';

import * as React from 'react';
import type { KnowledgeBaseDTO, UsageSummaryDTO, UsageTimeseriesDTO } from '@knowly/shared';
import { Card } from 'oryn-ui/card';
import { BarChart } from 'oryn-ui/chart';
import { EmptyState } from 'oryn-ui/empty-state';
import { ProgressIndicator, ProgressTrack } from 'oryn-ui/progress';
import { StatCard } from 'oryn-ui/stat-card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from 'oryn-ui/table';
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

  const pct = timeseries?.percentiles;
  const stageRows = [
    { label: 'Query Rewrite', pair: pct?.queryRewrite ?? { p50Ms: 0, p95Ms: 0 } },
    { label: 'Hybrid Retrieval', pair: pct?.retrieval ?? { p50Ms: 0, p95Ms: 0 } },
    { label: 'Cross-Encoder Rerank', pair: pct?.rerank ?? { p50Ms: 0, p95Ms: 0 } },
    { label: 'End-to-End Turn', pair: pct?.totalLatency ?? { p50Ms: 0, p95Ms: 0 } },
  ];
  const maxLatencyMs = Math.max(1, ...stageRows.map((r) => r.pair.p95Ms));
  const dailyChartData = (timeseries?.daily ?? []).map((bucket) => ({
    date: bucket.date.slice(5),
    Tokens: bucket.totalTokens,
  }));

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
          <StatCard
            title="Assistant Turns"
            value={
              <span className="font-mono">
                {(summary?.totalMessages ?? 0).toLocaleString('en-US')}
              </span>
            }
            icon={<MessageSquare className="h-4 w-4 text-zinc-400" />}
            className="rounded-2xl border-white/[0.06] bg-[#10131C]"
          />

          <StatCard
            title="Total Tokens"
            value={
              <span className="font-mono">
                {(summary?.totalTokens ?? 0).toLocaleString('en-US')}
              </span>
            }
            description={`${(summary?.promptTokens ?? 0).toLocaleString('en-US')} in · ${(summary?.completionTokens ?? 0).toLocaleString('en-US')} out`}
            icon={<Cpu className="h-4 w-4 text-zinc-400" />}
            className="rounded-2xl border-white/[0.06] bg-[#10131C]"
          />

          <StatCard
            title="Estimated Spend"
            value={
              <span className="font-mono">
                ${(summary?.estimatedCostUsd ?? 0).toFixed(4)}
              </span>
            }
            icon={<Coins className="h-4 w-4 text-amber-400/80" />}
            className="rounded-2xl border-white/[0.06] bg-[#10131C]"
          />

          <StatCard
            title="Avg Groundedness"
            value={
              <span className="font-mono">
                {Math.round((summary?.avgGroundednessScore ?? 0) * 100)}%
              </span>
            }
            description={`Avg latency ${summary?.avgLatencyMs ?? 0}ms`}
            icon={<Gauge className="h-4 w-4 text-emerald-400" />}
            className="rounded-2xl border-white/[0.06] bg-[#10131C]"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-7 p-5 rounded-2xl border-white/[0.06] bg-[#10131C] space-y-4 shadow-none">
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
              <EmptyState
                icon={Activity}
                title="No daily volume"
                description="No recorded assistant messages in this window yet."
                className="h-44 p-4"
              />
            ) : (
              <div className="space-y-1.5">
                <BarChart
                  data={dailyChartData}
                  index="date"
                  categories={['Tokens']}
                  colors={['#10b981']}
                  showXAxis={timeseries.daily.length <= 14}
                  aria-label="Daily token volume"
                />
                {timeseries.daily.length > 14 && (
                  <div className="flex justify-between text-[11px] font-mono text-zinc-500 px-1">
                    <span>{timeseries.daily[0]?.date}</span>
                    <span>{timeseries.daily[timeseries.daily.length - 1]?.date}</span>
                  </div>
                )}
              </div>
            )}
          </Card>

          <Card className="lg:col-span-5 p-5 rounded-2xl border-white/[0.06] bg-[#10131C] space-y-4 shadow-none">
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
                    <ProgressTrack className="h-2 bg-[#090A0F]">
                      <ProgressIndicator
                        value={p95Width}
                        className="absolute inset-y-0 left-0 bg-emerald-500/35 rounded-full"
                      />
                      <ProgressIndicator
                        value={p50Width}
                        className="absolute inset-y-0 left-0 bg-emerald-400 rounded-full"
                      />
                    </ProgressTrack>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>

        <Card className="p-5 rounded-2xl border-white/[0.06] bg-[#10131C] space-y-3 shadow-none">
          <div className="text-xs font-semibold text-white">Model Breakdown</div>
          {!timeseries || timeseries.byModel.length === 0 ? (
            <EmptyState
              icon={Cpu}
              title="No model telemetry"
              description="No model telemetry recorded yet."
              className="py-8"
            />
          ) : (
            <Table className="border-white/[0.06]">
              <TableHeader className="bg-transparent border-white/[0.06]">
                <TableRow className="border-white/[0.06] hover:bg-transparent">
                  <TableHead className="h-9 px-0 pr-4 normal-case tracking-normal font-medium text-zinc-400">
                    Model
                  </TableHead>
                  <TableHead className="h-9 px-0 pr-4 normal-case tracking-normal font-medium text-zinc-400">
                    Messages
                  </TableHead>
                  <TableHead className="h-9 px-0 pr-4 normal-case tracking-normal font-medium text-zinc-400">
                    Tokens
                  </TableHead>
                  <TableHead className="h-9 px-0 pr-4 normal-case tracking-normal font-medium text-zinc-400">
                    Avg Latency
                  </TableHead>
                  <TableHead className="h-9 px-0 normal-case tracking-normal font-medium text-zinc-400">
                    Est. Spend
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-white/[0.04] font-mono">
                {timeseries.byModel.map((m) => (
                  <TableRow key={m.modelUsed} className="border-white/[0.04] text-zinc-200">
                    <TableCell className="py-3 px-0 pr-4 font-sans text-xs font-medium">
                      {m.modelUsed}
                    </TableCell>
                    <TableCell className="py-3 px-0 pr-4 text-xs">
                      {m.messages.toLocaleString('en-US')}
                    </TableCell>
                    <TableCell className="py-3 px-0 pr-4 text-xs">
                      {m.totalTokens.toLocaleString('en-US')}
                    </TableCell>
                    <TableCell className="py-3 px-0 pr-4 text-xs">{m.avgLatencyMs}ms</TableCell>
                    <TableCell className="py-3 px-0 text-xs">
                      ${m.estimatedCostUsd.toFixed(4)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
