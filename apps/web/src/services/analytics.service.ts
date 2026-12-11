import type {
  EvaluationRunDTO,
  EvaluationTestCaseDTO,
  RagExecutionMode,
  UsageSummaryDTO,
  UsageTimeseriesDTO,
  UserLLMConfigDTO,
} from '@knowly/shared';
import { apiClient } from './http/axios-client';

export async function fetchUsageSummary(
  kbId?: string,
): Promise<UsageSummaryDTO | null> {
  try {
    const { data } = await apiClient.get<UsageSummaryDTO>('/usage/summary', {
      params: kbId ? { knowledgeBaseId: kbId } : undefined,
    });
    return data;
  } catch {
    return null;
  }
}

export async function fetchUsageTimeseries(
  kbId?: string,
  days = 30,
): Promise<UsageTimeseriesDTO | null> {
  try {
    const { data } = await apiClient.get<UsageTimeseriesDTO>('/usage/timeseries', {
      params: {
        days,
        ...(kbId ? { knowledgeBaseId: kbId } : {}),
      },
    });
    return data;
  } catch {
    return null;
  }
}

export async function fetchEvaluationRuns(
  knowledgeBaseId?: string,
): Promise<EvaluationRunDTO[]> {
  try {
    const { data } = await apiClient.get<EvaluationRunDTO[]>('/evaluation/runs', {
      params: knowledgeBaseId ? { knowledgeBaseId } : undefined,
    });
    return data;
  } catch {
    return [];
  }
}

export async function runEvaluationSuite(payload: {
  knowledgeBaseId: string;
  name?: string;
  mode?: RagExecutionMode;
  llmConfig?: UserLLMConfigDTO;
  testCases: EvaluationTestCaseDTO[];
}): Promise<EvaluationRunDTO | null> {
  try {
    const { data } = await apiClient.post<EvaluationRunDTO>('/evaluation/run', payload);
    return data;
  } catch {
    return null;
  }
}

