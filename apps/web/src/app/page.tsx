import { fetchKnowledgeBases } from '@/services/knowledge-base.service';
import { KnowlyStudio } from '@/components/knowly-studio';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  searchParams,
}: {
  searchParams?: Promise<{ kbId?: string }>;
}) {
  const [kbs, resolvedParams] = await Promise.all([
    fetchKnowledgeBases(),
    searchParams ? searchParams : Promise.resolve({}),
  ]);

  return (
    <KnowlyStudio
      initialKbs={kbs}
      initialSelectedKbId={(resolvedParams as { kbId?: string })?.kbId}
    />
  );
}
