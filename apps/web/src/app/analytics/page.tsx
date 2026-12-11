import { fetchKnowledgeBases, fetchUsageSummary, fetchUsageTimeseries } from '@/lib/api-client';
import { AnalyticsDashboard } from '@/components/analytics/analytics-dashboard';

export const dynamic = 'force-dynamic';

export default async function AnalyticsPage() {
  const [kbs, summary, timeseries] = await Promise.all([
    fetchKnowledgeBases(),
    fetchUsageSummary(),
    fetchUsageTimeseries(undefined, 30),
  ]);

  return (
    <AnalyticsDashboard
      initialKbs={kbs}
      initialSummary={summary}
      initialTimeseries={timeseries}
    />
  );
}

