'use client';

import * as React from 'react';
import type {
  EvaluationRunDTO,
  EvaluationTestCaseDTO,
  RagExecutionMode,
  UserLLMConfigDTO,
} from '@knowly/shared';
import { fetchEvaluationRuns, runEvaluationSuite } from '@/services/analytics.service';

/** Manages persisted evaluation suites, run history, and execution via analytics.service. */
export function useEvaluations(initialKbId: string, initialRuns: EvaluationRunDTO[]) {
  const [selectedKbId, setSelectedKbId] = React.useState(initialKbId);
  const [runs, setRuns] = React.useState<EvaluationRunDTO[]>(initialRuns);
  const [activeRunId, setActiveRunId] = React.useState<string | null>(
    initialRuns[0]?.id ?? null,
  );
  const [baselineRunId, setBaselineRunId] = React.useState<string>('none');
  const [isRunning, setIsRunning] = React.useState(false);
  const [statusError, setStatusError] = React.useState<string | null>(null);

  const refreshRuns = React.useCallback(async (kbId?: string) => {
    const nextRuns = await fetchEvaluationRuns(kbId || undefined);
    setRuns(nextRuns);
    if (nextRuns.length > 0) {
      setActiveRunId((prev) =>
        prev && nextRuns.some((r) => r.id === prev) ? prev : nextRuns[0].id,
      );
    }
  }, []);

  React.useEffect(() => {
    void refreshRuns(selectedKbId || undefined);
  }, [selectedKbId, refreshRuns]);

  const executeSuite = React.useCallback(
    async (payload: {
      name: string;
      mode: RagExecutionMode;
      testCases: EvaluationTestCaseDTO[];
    }) => {
      if (!selectedKbId) {
        setStatusError('Select a Knowledge Base first.');
        return null;
      }
      setStatusError(null);
      setIsRunning(true);
      try {
        let llmConfig: UserLLMConfigDTO | undefined;
        try {
          const stored = localStorage.getItem('knowly_user_llm_config');
          if (stored) llmConfig = JSON.parse(stored) as UserLLMConfigDTO;
        } catch {
          // Ignore storage errors
        }

        const created = await runEvaluationSuite({
          knowledgeBaseId: selectedKbId,
          name: payload.name,
          mode: payload.mode,
          llmConfig,
          testCases: payload.testCases,
        });

        if (!created) {
          setStatusError('Evaluation run failed. Check API connectivity and model configuration.');
          return null;
        }

        setRuns((prev) => [created, ...prev]);
        setActiveRunId(created.id);
        return created;
      } finally {
        setIsRunning(false);
      }
    },
    [selectedKbId],
  );

  const activeRun = runs.find((r) => r.id === activeRunId) ?? runs[0] ?? null;
  const baselineRun =
    baselineRunId !== 'none' ? runs.find((r) => r.id === baselineRunId) : undefined;

  return {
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
  };
}

