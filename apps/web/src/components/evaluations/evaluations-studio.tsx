'use client';

import * as React from 'react';
import type { EvaluationRunDTO, KnowledgeBaseDTO } from '@knowly/shared';
import { useEvaluations } from '@/hooks/use-evaluations';
import { AppShell } from '@/components/layout/app-shell';
import { EvaluationBuilder } from './evaluation-builder';
import { EvaluationResults } from './evaluation-results';

interface EvaluationsStudioProps {
  initialKbs: KnowledgeBaseDTO[];
  initialRuns: EvaluationRunDTO[];
}

/**
 * Interactive Evaluation Studio orchestrating suite construction and persisted run comparisons
 * inside the shared AppShell navigation layout.
 */
export function EvaluationsStudio({ initialKbs, initialRuns }: EvaluationsStudioProps) {
  const {
    selectedKbId,
    setSelectedKbId,
    runs,
    activeRun,
    baselineRun,
    baselineRunId,
    setBaselineRunId,
    setActiveRunId,
    isRunning,
    statusError,
    setStatusError,
    executeSuite,
  } = useEvaluations(initialKbs[0]?.id || '', initialRuns);

  return (
    <AppShell
      title="Evaluations"
      subtitle="Run multi-case RAG benchmarks and compare Context Recall, Groundedness, and Latency"
    >
      <div className="max-w-6xl mx-auto w-full p-5 sm:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <EvaluationBuilder
            kbs={initialKbs}
            selectedKbId={selectedKbId}
            isRunning={isRunning}
            statusError={statusError}
            onSelectKb={setSelectedKbId}
            onError={setStatusError}
            onRunSuite={async (payload) => {
              await executeSuite(payload);
            }}
          />

          <EvaluationResults
            runs={runs}
            activeRun={activeRun}
            baselineRun={baselineRun}
            baselineRunId={baselineRunId}
            onSelectRun={setActiveRunId}
            onSelectBaseline={setBaselineRunId}
          />
        </div>
      </div>
    </AppShell>
  );
}
