'use client';

import * as React from 'react';
import { AgentStepDTO, AgentStepType } from '@knowly/shared';
import { Button } from '@knowly/ui';
import {
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  GitBranch,
  Loader2,
  RefreshCw,
  SearchCheck,
  ShieldAlert,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { PendingToolApprovalUI } from './studio-config';

interface AgentTracePanelProps {
  steps?: AgentStepDTO[];
  thinkingText?: string;
  isThinkingInProgress?: boolean;
  isStreaming?: boolean;
  latencyMs?: number;
  pendingApproval?: PendingToolApprovalUI;
  onResolveApproval?: (approved: boolean) => void;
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
 * Claude-style collapsible thinking & reasoning trace supporting both
 * Module 4 Agent steps and model `<think>...</think>` reasoning blocks.
 */
export function AgentTracePanel({
  steps,
  thinkingText,
  isThinkingInProgress,
  isStreaming,
  latencyMs,
  pendingApproval,
  onResolveApproval,
}: AgentTracePanelProps) {
  const hasSteps = Boolean(steps && steps.length > 0);
  const hasThinking = Boolean(thinkingText && thinkingText.trim().length > 0);
  const [expanded, setExpanded] = React.useState(false);
  const userToggledRef = React.useRef(false);

  const runningStep = steps?.find((s) => s.status === 'running');
  const isActivelyThinking = Boolean(
    pendingApproval ||
      runningStep ||
      isThinkingInProgress ||
      (isStreaming && hasSteps && latencyMs === undefined),
  );

  React.useEffect(() => {
    if (pendingApproval) {
      setExpanded(true);
      return;
    }
    if (userToggledRef.current) return;
    if (isActivelyThinking) {
      setExpanded(true);
    } else if (!isStreaming && (hasSteps || hasThinking)) {
      setExpanded(false);
    }
  }, [pendingApproval, isActivelyThinking, isStreaming, hasSteps, hasThinking]);

  if (!hasSteps && !hasThinking && !pendingApproval) return null;

  const durationText =
    latencyMs !== undefined ? `${(latencyMs / 1000).toFixed(latencyMs >= 1000 ? 1 : 2)}s` : null;

  const summaryTitle = pendingApproval
    ? `Approval required · ${pendingApproval.toolName}`
    : isActivelyThinking
      ? runningStep
        ? `Thinking · ${runningStep.title}...`
        : 'Thinking...'
      : durationText
        ? `Thought for ${durationText}`
        : 'Reasoning & Thinking';

  const handleToggle = () => {
    userToggledRef.current = true;
    setExpanded((prev) => !prev);
  };

  return (
    <div className="mb-3 rounded-xl border border-zinc-800/90 bg-[#0B0D13] overflow-hidden">
      <button
        type="button"
        onClick={handleToggle}
        className="w-full flex items-center justify-between px-3.5 py-2 text-xs hover:bg-zinc-900/70 transition-colors cursor-pointer"
        aria-expanded={expanded}
      >
        <div className="flex items-center gap-2 min-w-0">
          {isActivelyThinking ? (
            <Loader2 className="h-3.5 w-3.5 text-amber-400 animate-spin shrink-0" />
          ) : (
            <Brain className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
          )}
          <span className="font-medium text-zinc-300 truncate">{summaryTitle}</span>
          {hasSteps && steps && (
            <span className="px-1.5 py-0.5 rounded bg-zinc-800/90 border border-zinc-700/80 text-[10px] font-mono text-zinc-400 shrink-0">
              {steps.length} {steps.length === 1 ? 'step' : 'steps'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 shrink-0">
          <span className="hidden sm:inline">{expanded ? 'Hide' : 'Show thinking'}</span>
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-zinc-800/80 px-3.5 py-3 space-y-2.5 bg-[#090B10]">
          {hasThinking && thinkingText && (
            <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/40 p-2.5 text-xs text-zinc-300 whitespace-pre-wrap leading-relaxed font-mono">
              {thinkingText}
            </div>
          )}

          {hasSteps &&
            steps?.map((step) => {
              const meta = STEP_LABELS[step.type];
              return (
                <div
                  key={step.id}
                  className="flex items-start gap-2.5 text-xs bg-zinc-900/45 rounded-lg px-3 py-2 border border-zinc-800/70"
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

          {pendingApproval && onResolveApproval && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/[0.07] p-3 space-y-2.5">
              <div className="flex items-start gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-xs font-semibold text-amber-200">
                    Confirm external tool execution: <code className="font-mono">{pendingApproval.toolName}</code>
                  </div>
                  {pendingApproval.rationale && (
                    <p className="text-[11px] text-zinc-300">{pendingApproval.rationale}</p>
                  )}
                  <pre className="p-2 rounded bg-[#090B10] border border-zinc-800 text-[10px] font-mono text-zinc-300 overflow-x-auto">
                    {JSON.stringify(pendingApproval.toolArgs, null, 2)}
                  </pre>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-xs h-7 text-zinc-300 hover:text-white"
                  onClick={() => onResolveApproval(false)}
                >
                  Deny
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  className="text-xs h-7"
                  onClick={() => onResolveApproval(true)}
                >
                  Approve &amp; Continue
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
