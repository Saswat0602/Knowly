import { fetchEvaluationRuns, fetchKnowledgeBases } from '@/lib/api-client';
import { EvaluationsStudio } from '@/components/evaluations/evaluations-studio';

export const dynamic = 'force-dynamic';

export default async function EvaluationsPage() {
  const [kbs, runs] = await Promise.all([
    fetchKnowledgeBases(),
    fetchEvaluationRuns(),
  ]);

  return <EvaluationsStudio initialKbs={kbs} initialRuns={runs} />;
}

