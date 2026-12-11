import { fetchKnowledgeBases } from '@/services/knowledge-base.service';
import { IntegrationsWorkspace } from '@/components/integrations/integrations-workspace';

export const dynamic = 'force-dynamic';

export default async function IntegrationsPage() {
  const kbs = await fetchKnowledgeBases();
  return <IntegrationsWorkspace initialKbs={kbs} />;
}
