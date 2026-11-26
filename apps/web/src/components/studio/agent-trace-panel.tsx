'use client';

import * as React from 'react';
import { AgentStepDTO, AgentStepType } from '@knowly/shared';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  GitBranch,
  Loader2,
  RefreshCw,
  SearchCheck,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react';

interface AgentTracePanelProps {
  steps?: AgentStepDTO[];
  isStreaming?: boolean;
}

const STEP_LABELS: Record<AgentStepType, { label: string; badgeClass: string }> = {
  plan: { label: 'Plan', badgeClass: 'bg-sky-500/10 text-sky-300 border-sky-500/30' },
  decompose: { label: 'Decompose', badgeClass: 'bg-indigo-500/10 text-indigo-300 border-indigo-500/30' },
  tool_call: { label: 'Tool', badgeClass: 'bg-amber-500/10 text-amber-300 border-amber-500/30' },
  tool_result: { label: 'Result', badgeClass: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30' },
  evaluate: { label: 'CRAG Grade', badgeClass: 'bg-violet-500/10 text-violet-300 border-violet-500/30' },
  reformulate: { label: 'Reformulate', badgeClass: 'bg-orange-500/10 text-orange-300 border-orange-500/30' },
  synthesize: { label: 'Synthesize', badgeClass: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30' },
};

function StepIcon({ type, status }: { type: AgentStepType; status: AgentStepDTO['status'] }) {
  if (status === 'running') {
    return <Loader2 className="h-3.5 w-3.5 text-amber-400 animate-spin shrink-0" />;
  }
  if (status === 'failed') {
    return <XCircle className="h-3.5 w-3.5 text-rose-400 shrink-0" />;
  }
  switch (type) {
    case 'plan':
      return <Cpu className="h-3.5 w-3.5 text-sky-400 shrink-0" />;
    case 'decompose':
      return <GitBranch className="h-3.5 w-3.5 text-indigo-400 shrink-0" />;
    case 'tool_call':
    case 'tool_result':
      return <Wrench className="h-3.5 w-3.5 text-amber-400 shrink-0" />;
    case 'evaluate':
      return <SearchCheck className="h-3.5 w-3.5 text-violet-400 shrink-0" />;
    case 'reformulate':
      return <RefreshCw className="h-3.5 w-3.5 text-orange-400 shrink-0" />;
    case 'synthesize':
      return <Sparkles className="h-3.5 w-3.5 text-emerald-400 shrink-0" />;
    default:
      return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />;
  }
}

/**
 * Collapsible timeline showing autonomous agent planning, query decomposition,
 * tool executions, and Corrective RAG grading steps.
 */
export function AgentTracePanel({ steps, isStreaming }: AgentTracePanelProps) {
  const [expanded, setExpanded] = React.useState(Boolean(isStreaming));

  React.useEffect(() => {
    if (isStreaming && steps && steps.length > 0) {
      setExpanded(true);
    }
  }, [isStreaming, steps?.length]);

  if (!steps || steps.length === 0) return null;

  const hasRunning = steps.some((s) => s.status === 'running');

  return (
    <div className="mb-3 rounded-lg border border-zinc-800 bg-zinc-950/70 overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between px-3 py-2 text-xs hover:bg-zinc-900/70 transition-colors cursor-pointer"
        aria-expanded={expanded}
      >
        <div className="flex items-center gap-2 min-w-0">
          {hasRunning || isStreaming ? (
            <Loader2 className="h-3.5 w-3.5 text-amber-400 animate-spin shrink-0" />
          ) : (
            <Cpu className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          )}
          <span className="font-medium text-zinc-200 truncate">
            {hasRunning ? 'Agent Workflow Running' : 'Agent Reasoning Trace'}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700/80 text-[10px] font-mono text-zinc-400">
            {steps.length} {steps.length === 1 ? 'step' : 'steps'}
          </span>
        </div>

        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-zinc-800/80 px-3 py-2.5 space-y-2">
          {steps.map((step) => {
            const meta = STEP_LABELS[step.type];
            return (
              <div
                key={step.id}
                className="flex items-start gap-2.5 text-xs bg-zinc-900/40 rounded-md px-2.5 py-2 border border-zinc-800/60"
              >
                <div className="mt-0.5">
                  <StepIcon type={step.type} status={step.status} />
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                      <span className="font-medium text-zinc-200 truncate">{step.title}</span>
                    </div>

                    {step.durationMs !== undefined && (
                      <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                        {step.durationMs}ms
                      </span>
                    )}
                  </div>

                  {step.toolArgs && Object.keys(step.toolArgs).length > 0 && (
                    <div className="text-[10px] font-mono text-zinc-400 truncate">
                      args: {JSON.stringify(step.toolArgs)}
                    </div>
                  )}

                  {(step.resultSummary || step.detail) && (
                    <div className="text-[11px] text-zinc-400 leading-relaxed break-words">
                      {step.resultSummary || step.detail}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

