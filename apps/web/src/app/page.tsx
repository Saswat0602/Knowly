import { fetchApiHealth, fetchKnowledgeBases } from '@/lib/api-client';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Badge, StatusIndicator } from '@knowly/ui';
import { KnowledgeBaseManager } from '@/components/knowledge-base-section';

export default async function HomePage() {
  const [apiHealth, kbs] = await Promise.all([
    fetchApiHealth(),
    fetchKnowledgeBases(),
  ]);

  return (
    <main className="min-h-screen px-6 py-10 max-w-7xl mx-auto space-y-12">
      {/* Top Header */}
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-6 border-b border-zinc-800">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight text-white">Knowly</h1>
            <Badge variant="default">Milestone 2 Ingestion Ready</Badge>
          </div>
          <p className="text-sm text-zinc-400 mt-1">
            Enterprise Multi-Tenant AI Knowledge Platform & Autonomous RAG Engine
          </p>
        </div>

        <div className="flex items-center gap-4 bg-zinc-900 border border-zinc-800 px-4 py-2.5 rounded-lg text-sm">
          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-400">Next.js Web:</span>
            <StatusIndicator status="online" label="3000" />
          </div>
          <div className="h-4 w-px bg-zinc-800" />
          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-400">NestJS API:</span>
            <StatusIndicator
              status={apiHealth ? 'online' : 'offline'}
              label={apiHealth ? `4000 (${apiHealth.status})` : 'Offline (Start API)'}
            />
          </div>
        </div>
      </header>

      {/* Interactive Step 3 & 4: Knowledge Bases & Document Ingestion */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-white">
              Document Ingestion & Knowledge Bases (Step 3 & 4)
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Create knowledge bases, upload PDF/DOCX/TXT files, and verify storage in local disk (<code className="text-zinc-300">data/uploads</code>).
            </p>
          </div>
          <Badge variant="success">Local Disk Storage Active</Badge>
        </div>

        <KnowledgeBaseManager initialKbs={kbs} />
      </section>

      {/* Monorepo Architecture Overview Cards */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight text-white">Monorepo Topology & Services</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="border-blue-500/20 bg-blue-950/10">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>apps/web</CardTitle>
                <Badge variant="default">Frontend</Badge>
              </div>
              <CardDescription>Next.js 15 App Router</CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-zinc-400 space-y-2">
              <p>• Knowledge Base Dashboard & File Upload</p>
              <p>• Real-time Agent Chat & Source Citations</p>
              <p>• Communicating directly with NestJS API</p>
            </CardContent>
          </Card>

          <Card className="border-emerald-500/20 bg-emerald-950/10">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>apps/api</CardTitle>
                <Badge variant="success">Backend</Badge>
              </div>
              <CardDescription>NestJS Enterprise REST API</CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-zinc-400 space-y-2">
              <p>• Authentication & RBAC permissions</p>
              <p>• Knowledge Bases & Document Registry</p>
              <p>• BullMQ Queue Dispatcher & Prisma Service</p>
            </CardContent>
          </Card>

          <Card className="border-amber-500/20 bg-amber-950/10">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>apps/worker</CardTitle>
                <Badge variant="warning">Worker</Badge>
              </div>
              <CardDescription>BullMQ Asynchronous Engine</CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-zinc-400 space-y-2">
              <p>• Document Extraction (PDF, DOCX, TXT, MD)</p>
              <p>• Intelligent Chunking & Recursive Splitters</p>
              <p>• Embedding Generation & Vector Indexing</p>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Shared Packages Grid */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight text-white">Shared Modular Packages</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
          <div className="p-4 rounded-lg bg-zinc-900 border border-zinc-800 space-y-1">
            <div className="text-sm font-semibold text-white">@knowly/database</div>
            <div className="text-xs text-zinc-400">Prisma schema, PostgreSQL + pgvector client</div>
          </div>
          <div className="p-4 rounded-lg bg-zinc-900 border border-zinc-800 space-y-1">
            <div className="text-sm font-semibold text-white">@knowly/shared</div>
            <div className="text-xs text-zinc-400">Enums, types, DTO contracts & Zod schemas</div>
          </div>
          <div className="p-4 rounded-lg bg-zinc-900 border border-zinc-800 space-y-1">
            <div className="text-sm font-semibold text-white">@knowly/ai-core</div>
            <div className="text-xs text-zinc-400">LLM & embedding provider abstractions</div>
          </div>
          <div className="p-4 rounded-lg bg-zinc-900 border border-zinc-800 space-y-1">
            <div className="text-sm font-semibold text-white">@knowly/rag</div>
            <div className="text-xs text-zinc-400">Chunking, hybrid retriever & reranker</div>
          </div>
          <div className="p-4 rounded-lg bg-zinc-900 border border-zinc-800 space-y-1">
            <div className="text-sm font-semibold text-white">@knowly/config</div>
            <div className="text-xs text-zinc-400">TS configs, env validator & linting</div>
          </div>
          <div className="p-4 rounded-lg bg-zinc-900 border border-zinc-800 space-y-1">
            <div className="text-sm font-semibold text-white">@knowly/ui</div>
            <div className="text-xs text-zinc-400">Component design system & Tailwind</div>
          </div>
        </div>
      </section>

      {/* RAG Two-Pipeline Architecture Breakdown */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight text-white">Architectural Pipelines</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-6 rounded-xl border border-zinc-800 bg-zinc-900/50 space-y-3">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-blue-500" />
              <h3 className="font-semibold text-white">1. Document Ingestion Pipeline</h3>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Upload Document → NestJS API → MinIO/S3 Storage → BullMQ Queue → Background Worker →
              Extraction → Cleaning → Recursive Chunking → OpenAI Embedding Generation → PostgreSQL (pgvector).
            </p>
          </div>

          <div className="p-6 rounded-xl border border-zinc-800 bg-zinc-900/50 space-y-3">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <h3 className="font-semibold text-white">2. Question-Answering (RAG) Pipeline</h3>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              User Query → Query Rewriting → Hybrid Retrieval (Vector + Full-Text) → Cross-Encoder
              Reranking → Context Construction with Citations → LLM Streaming Generation.
            </p>
          </div>
        </div>
      </section>

      {/* Verification Instructions */}
      <footer className="p-4 rounded-lg bg-zinc-900/80 border border-zinc-800 text-xs text-zinc-400 flex flex-col md:flex-row md:items-center md:justify-between gap-2">
        <span>Milestone 1 Monorepo Setup & Architecture Verified</span>
        <span>Run <code className="bg-zinc-800 px-1.5 py-0.5 rounded text-zinc-200">pnpm docker:up</code> to start PostgreSQL + Redis</span>
      </footer>
    </main>
  );
}

