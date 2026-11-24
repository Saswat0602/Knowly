import { fetchApiHealth, fetchKnowledgeBases } from '@/lib/api-client';
import { KnowlyStudio } from '@/components/knowly-studio';

export default async function HomePage() {
  const [apiHealth, kbs] = await Promise.all([
    fetchApiHealth(),
    fetchKnowledgeBases(),
  ]);

  return (
    <main className="h-screen w-screen overflow-hidden flex flex-col bg-[#090A0F]">
      <KnowlyStudio initialKbs={kbs} apiOnline={Boolean(apiHealth)} />
    </main>
  );
}
