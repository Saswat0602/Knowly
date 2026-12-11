import { fetchKnowledgeBases } from '@/services/knowledge-base.service';
import { KnowledgeWorkspace } from '@/components/knowledge/knowledge-workspace';

export const dynamic = 'force-dynamic';

export default async function KnowledgePage({
  searchParams,
}: {
  searchParams?: Promise<{ kbId?: string }>;
}) {
  const [kbs, resolvedParams] = await Promise.all([
    fetchKnowledgeBases(),
    searchParams ? searchParams : Promise.resolve({}),
  ]);

  return (
    <KnowledgeWorkspace
      initialKbs={kbs}
      initialSelectedKbId={(resolvedParams as { kbId?: string })?.kbId}
    />
  );
}
