import { fetchKnowledgeBases } from '@/services/knowledge-base.service';
import { fetchUsageSummary, fetchUsageTimeseries } from '@/services/analytics.service';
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

