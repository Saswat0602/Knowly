'use client';

import * as React from 'react';
import type { EvaluationRunDTO } from '@knowly/shared';
import { Badge } from 'oryn-ui/badge';
import { Card } from 'oryn-ui/card';
import { EmptyState } from 'oryn-ui/empty-state';
import { StatCard } from 'oryn-ui/stat-card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'oryn-ui/select';
import { CheckCircle2, FlaskConical, XCircle } from 'lucide-react';

function formatPct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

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

function formatDelta(current: number, baseline?: number, isMs = false): string | null {
  if (baseline === undefined) return null;
  const diff = current - baseline;
  if (Math.abs(diff) < (isMs ? 1 : 0.005)) return null;
  if (isMs) {
    return `${diff > 0 ? '+' : ''}${Math.round(diff)}ms`;
  }
  const pct = Math.round(diff * 100);
  return `${pct > 0 ? '+' : ''}${pct}%`;
}

interface EvaluationResultsProps {
  runs: EvaluationRunDTO[];
  activeRun: EvaluationRunDTO | null;
  baselineRun?: EvaluationRunDTO;
  baselineRunId: string;
  onSelectRun: (runId: string) => void;
  onSelectBaseline: (runId: string) => void;
}

/** Historical evaluation run switcher, aggregate KPI delta cards, and per-case results. */
export function EvaluationResults({
  runs,
  activeRun,
  baselineRun,
  baselineRunId,
  onSelectRun,
  onSelectBaseline,
}: EvaluationResultsProps) {
  const baselineLabel = baselineRun
    ? `${baselineRun.name} (${formatPct(baselineRun.avgGroundednessScore)})`
    : 'No baseline';

  return (
    <section className="lg:col-span-7 space-y-5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Persisted Evaluation Runs</h2>
          <p className="text-xs text-zinc-400">
            Compare Context Recall, Citation Accuracy, Groundedness, and Latency over time.
          </p>
        </div>
        {runs.length > 1 && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-zinc-400">Compare vs:</span>
            <Select value={baselineRunId} onValueChange={onSelectBaseline}>
              <SelectTrigger
                className="h-9 w-52 bg-[#10131C] border-white/[0.08] text-xs text-zinc-200"
                aria-label="Baseline evaluation run"
              >
                <SelectValue>{baselineLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent className="bg-[#151823] border-white/[0.08] text-zinc-100">
                <SelectItem value="none" className="text-xs">
                  No baseline
                </SelectItem>
                {runs
                  .filter((r) => r.id !== activeRun?.id)
                  .map((r) => (
                    <SelectItem key={r.id} value={r.id} className="text-xs">
                      {r.name} ({formatPct(r.avgGroundednessScore)})
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {runs.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {runs.map((r) => {
            const isActive = activeRun?.id === r.id;
            return (
              <Card
                key={r.id}
                clickable
                onClick={() => onSelectRun(r.id)}
                className={`px-3.5 py-2.5 rounded-xl text-left shrink-0 shadow-none ${
                  isActive
                    ? 'bg-white/[0.1] border-white/[0.15] text-white'
                    : 'bg-[#10131C] border-white/[0.06] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
                }`}
              >
                <div className="text-xs font-medium truncate max-w-[160px]">{r.name}</div>
                <div className="text-[11px] font-mono text-zinc-500 mt-0.5">
                  {r.passed}/{r.totalCases} pass · {r.executionMode}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {!activeRun ? (
        <Card className="rounded-2xl border-white/[0.06] bg-[#10131C] shadow-none">
          <EmptyState
            icon={FlaskConical}
            title="No evaluation runs yet"
            description="No evaluation runs recorded yet. Run your first benchmark suite on the left."
            className="py-16"
          />
        </Card>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            {[
              {
                label: 'Context Recall',
                value: formatPct(activeRun.avgContextRecall),
                delta: formatDelta(activeRun.avgContextRecall, baselineRun?.avgContextRecall),
                isMs: false,
              },
              {
                label: 'Citation Accuracy',
                value: formatPct(activeRun.avgCitationAccuracy),
                delta: formatDelta(activeRun.avgCitationAccuracy, baselineRun?.avgCitationAccuracy),
                isMs: false,
              },
              {
                label: 'Groundedness',
                value: formatPct(activeRun.avgGroundednessScore),
                delta: formatDelta(
                  activeRun.avgGroundednessScore,
                  baselineRun?.avgGroundednessScore,
                ),
                isMs: false,
              },
              {
                label: 'Avg Latency',
                value: `${Math.round(activeRun.avgLatencyMs)}ms`,
                delta: formatDelta(activeRun.avgLatencyMs, baselineRun?.avgLatencyMs, true),
                isMs: true,
              },
            ].map((metric) => {
              const direction = !metric.delta
                ? undefined
                : metric.delta.startsWith('+')
                  ? metric.isMs
                    ? 'down'
                    : 'up'
                  : metric.isMs
                    ? 'up'
                    : 'down';
              return (
                <StatCard
                  key={metric.label}
                  title={metric.label}
                  value={<span className="font-mono text-xl">{metric.value}</span>}
                  trend={
                    metric.delta
                      ? { value: metric.delta, direction }
                      : undefined
                  }
                  size="sm"
                  className="rounded-2xl border-white/[0.06] bg-[#10131C]"
                />
              );
            })}
          </div>

          <Card className="rounded-2xl border-white/[0.06] bg-[#10131C] overflow-hidden shadow-none">
            <div className="px-5 py-3.5 border-b border-white/[0.05] flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
              <span className="font-medium text-zinc-200">
                Per-Case Results ({activeRun.passed} passed / {activeRun.failed} failed)
              </span>
              <span className="font-mono text-[11px]">
                {activeRun.modelUsed || 'mock'} · {formatUtcTimestamp(activeRun.createdAt)}
              </span>
            </div>

            <div className="divide-y divide-white/[0.05]">
              {activeRun.results.map((tc, index) => (
                <div key={`${tc.query}-${index}`} className="p-4 sm:px-5 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-xs font-medium text-white">{tc.query}</div>
                    {tc.passed ? (
                      <Badge variant="success" size="sm" className="gap-1 font-mono text-[11px] shrink-0">
                        <CheckCircle2 className="h-3 w-3" />
                        PASS
                      </Badge>
                    ) : (
                      <Badge variant="destructive" size="sm" className="gap-1 font-mono text-[11px] shrink-0">
                        <XCircle className="h-3 w-3" />
                        FAIL
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400 line-clamp-3 leading-relaxed">
                    {tc.answer || '(No answer returned)'}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-zinc-500">
                    <span>Recall {formatPct(tc.contextRecall)}</span>
                    <span>Citation {formatPct(tc.citationAccuracy)}</span>
                    <span>Grounded {formatPct(tc.groundednessScore)}</span>
                    <span>{tc.latencyMs}ms</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </section>
  );
}

