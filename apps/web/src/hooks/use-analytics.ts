'use client';

import * as React from 'react';
import type { UsageSummaryDTO, UsageTimeseriesDTO } from '@knowly/shared';
import { fetchUsageSummary, fetchUsageTimeseries } from '@/services/analytics.service';

/** Manages workspace telemetry summary and timeseries queries by KB and time window. */
export function useAnalytics(
  initialSummary: UsageSummaryDTO | null,
  initialTimeseries: UsageTimeseriesDTO | null,
) {
  const [selectedKbId, setSelectedKbId] = React.useState<string>('all');
  const [windowDays, setWindowDays] = React.useState<string>('30');
  const [summary, setSummary] = React.useState<UsageSummaryDTO | null>(initialSummary);
  const [timeseries, setTimeseries] = React.useState<UsageTimeseriesDTO | null>(
    initialTimeseries,
  );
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

  const changeKb = React.useCallback(
    (val: string) => {
      setSelectedKbId(val);
      void refreshTelemetry(val, windowDays);
    },
    [refreshTelemetry, windowDays],
  );

  const changeWindow = React.useCallback(
    (val: string) => {
      setWindowDays(val);
      void refreshTelemetry(selectedKbId, val);
    },
    [refreshTelemetry, selectedKbId],
  );

  return {
    selectedKbId,
    windowDays,
    summary,
    timeseries,
    isLoading,
    changeKb,
    changeWindow,
  };
}

