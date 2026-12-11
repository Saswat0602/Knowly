# Knowly — Scale, Architecture & Growth Roadmap

This roadmap captures concrete engineering upgrades, architectural scaling fixes, and high-leverage features (including **MCP** and **LangGraph**) derived directly from auditing the current Knowly codebase.

---

## 1. Current Architecture Audit & Scaling Bottlenecks

Modules 1–5 give Knowly a complete foundation: Next.js 15 Studio (`apps/web`), NestJS API (`apps/api`), BullMQ Worker (`apps/worker`), Python FastAPI RAG microservice (`apps/rag-service`), PostgreSQL + pgvector, ChromaDB, and Redis.

However, the codebase currently hits specific bottlenecks when scaling to larger teams, 100k+ chunks, or external integrations:

| Area | Current State in Codebase | Bottleneck / Gap at Scale |
|---|---|---|
| **pgvector & FTS** | `packages/database/prisma/migrations/20261125093949_init/migration.sql` creates `embedding vector(384)` and `RagService` runs `to_tsvector('english', dc.content)` | **No HNSW/IVFFlat vector index** and **no GIN FTS index**. Queries perform sequential scans (`O(N)`), degrading past ~50k chunks. |
| **Chunking & Parsing** | `TextChunker` slices fixed `800`-char windows (`apps/rag-service/app/services/chunker.py`) | Splits Markdown tables, code blocks, and PDF headings mid-context; lacks parent-child or contextual chunk headers. |
| **Agent Engine** | Custom `AgentWorkflowRunner` (`packages/ai-core/src/agents/agent-runner.ts`) | Clean and fast for single-turn CRAG, but lacks **durable checkpoints**, **human-in-the-loop (HITL) approval**, and **multi-agent subgraphs**. |
| **External Ecosystem** | Tools are hardcoded in `knowledge-tools.factory.ts` | No **MCP Server** (external agents cannot query Knowly) and no **MCP Client** (Knowly agents cannot query Notion, GitHub, Jira, DBs). |
| **Caching & Costs** | Streaming estimates tokens via `chars / 4`; no query caching | Repeated queries re-run embedding, Chroma/pgvector, FlashRank, and LLM synthesis every time. |
| **Auth & Security** | `WorkspaceAuthGuard` falls back to demo workspace unless `REQUIRE_AUTH=true`; API keys stay in `localStorage` | No **Workspace API Keys** (`kn_live_...`), no **RBAC guards** per role, no **document-level ACLs**, no **audit logs**, and no server-side encrypted key vault. |
| **Frontend Product** | `POST /evaluation/run` & `GET /usage/summary` exist in API; no dedicated UI tabs yet | Users cannot run golden-set evaluations, view cost breakdowns, inspect DLQ failed jobs, or embed a chat widget on external sites. |
| **DevOps & CI** | `docker-compose.yml` only runs MinIO & Chroma; no app `Dockerfile`s or GitHub Actions | Cannot deploy reproducibly to staging/prod or auto-run `pnpm build`, `api test`, and `pytest` on PRs. |

---

## 2. Recommended Priority Roadmap

> [!NOTE]
> **Phase 6A and Phase 6B are complete & verified.** Detailed implementation plans for the phases live in `plan/`:
> - [PHASE_6B_MCP_AND_CONNECTORS.md](file:///home/saswatranjanmohanty/Desktop/personal%20projects/ai-projects/Knowly/plan/PHASE_6B_MCP_AND_CONNECTORS.md) — ✅ DONE (Workspace API Keys, MCP Server/Client & Data Connectors)
> - [PHASE_6C_LANGGRAPH_AND_ANALYTICS_UI.md](file:///home/saswatranjanmohanty/Desktop/personal%20projects/ai-projects/Knowly/plan/PHASE_6C_LANGGRAPH_AND_ANALYTICS_UI.md) — LangGraph Checkpoints/HITL, Eval & Analytics UI, Embeddable Widget
> - [PHASE_6D_ENTERPRISE_AND_DEVOPS.md](file:///home/saswatranjanmohanty/Desktop/personal%20projects/ai-projects/Knowly/plan/PHASE_6D_ENTERPRISE_AND_DEVOPS.md) — RBAC, Document ACLs, Encrypted Key Vault, Audit Logs, OTel & Docker/CI

```mermaid
flowchart LR
    P0["✅ Phase 6A (DONE)<br/>pgvector HNSW + GIN Indexes<br/>Redis Semantic Cache<br/>Heading/Parent Chunking<br/>Exact Stream Token Usage"] --> P1["✅ Phase 6B (DONE)<br/>Workspace API Keys<br/>Knowly MCP Server & Client<br/>Web / GitHub Sync"]
    P1 --> P2["Phase 6C (LangGraph & UI)<br/>LangGraph Checkpoints + HITL<br/>Eval & Analytics Studio UI<br/>Embeddable Widget + Personas"]
    P2 --> P3["Phase 6D (Enterprise & Ops)<br/>RBAC, ACLs & Key Vault<br/>Audit Logs & DLQ Monitor<br/>OTel, Dockerfiles + CI/CD"]
```

---

## 3. Detailed Recommendations

### A. Database, Retrieval & Caching Scaling (High Impact, Low Effort)

1. **Add pgvector HNSW + PostgreSQL GIN Indexes**
   - Create a Prisma migration with raw SQL for:
     - `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_document_chunks_embedding_hnsw ON document_chunks USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64);`
     - Add a stored generated `tsvector` column + GIN index on `document_chunks.content` so `retrieveKeywordChunks` stops computing `to_tsvector()` on every row at query time.
2. **Redis Semantic + Exact Query Cache**
   - Hash `(knowledgeBaseId, scopedDocIds, normalizedQuery, enableHybrid, model)` for exact hits, or compare query embedding cosine similarity (`>= 0.96`) against cached KB queries.
   - Invalidate cached keys for a `knowledgeBaseId` whenever a document in that KB finishes indexing or is deleted.
3. **Upgrade Chunking & Contextual Retrieval**
   - Upgrade `apps/rag-service/app/services/chunker.py` & `extractor.py` to support heading-aware Markdown/PDF splitting (preserving tables and code blocks) and prepend `[Document: <title> | Section: <heading>]` to each chunk before embedding (Anthropic "Contextual Retrieval" pattern).
   - Add **Parent-Child Retrieval**: embed small 250-token child chunks for sharp vector matching, return the 900-token parent window to the LLM for richer context.
4. **Capture Exact Streaming Token Usage**
   - Pass `stream_options: { include_usage: true }` in OpenAI-compatible providers (`openai`, `groq`, `openrouter`, `anthropic`) and yield a final usage metadata frame from `ILLMProvider.streamChatCompletion` instead of estimating via `chars / 4`.

---

### B. Model Context Protocol (MCP) — Two-Way Integration

Implementing MCP turns Knowly from a standalone web app into an enterprise knowledge backbone:

1. **Knowly as an MCP Server (Recommended First)**
   - Add an MCP endpoint (`/mcp` via Streamable HTTP/SSE using `@modelcontextprotocol/sdk`) in `apps/api` or a dedicated `packages/mcp-server` package, authenticated with Workspace API Keys.
   - Expose tools & resources:
     - `search_knowledge_base(knowledgeBaseId, query, topK)`
     - `list_knowledge_bases()`
     - `list_documents(knowledgeBaseId)`
     - `read_document_chunks(documentId)`
     - `ask_knowly_agent(knowledgeBaseId, question)`
   - **Result**: Engineers can connect **Claude Desktop, Cursor, VS Code, or Antigravity** directly to their team's Knowly Knowledge Bases.

2. **Knowly as an MCP Client (Agent Tool Federation)**
   - Add a `McpServerConnection` Prisma model (encrypted URL/headers/env per workspace).
   - In `AgentWorkflowService` / `knowledge-tools.factory.ts`, dynamically connect to enabled workspace MCP servers (`Notion`, `GitHub`, `Jira`, `Linear`, `PostgreSQL`, `Slack`), convert MCP tool JSON schemas to Zod schemas, and let the agent combine internal KB docs with live external tools in one reasoning trace.

---

### C. LangGraph — When & How to Adopt It

Your current TypeScript `AgentWorkflowRunner` (`packages/ai-core/src/agents/agent-runner.ts`) is lean, fast, and deterministic for **Plan → Tool Exec → CRAG Grade → Reformulate → Synthesis**. **Do not replace it just for parity.**

Adopt **`@langchain/langgraph`** (TypeScript in `packages/ai-core`, or Python `langgraph` in `apps/rag-service`) specifically when you need these 3 capabilities:

1. **Durable Execution & Postgres Checkpointing (`PostgresSaver`)**
   - Persist graph state after every node (`plan`, `tool_call`, `grade`, `synthesize`). If a worker restarts or an SSE stream drops mid-research, resume from the exact checkpoint using `thread_id = conversationId`.
2. **Human-in-the-Loop (HITL) Interrupts**
   - Use LangGraph `interrupt()` before executing mutating external MCP tools (e.g., creating a Jira ticket, posting to Slack, running SQL). Stream an `approval_required` SSE event to the Studio UI and resume the graph once the user clicks **Approve**.
3. **Multi-Agent Supervisor Subgraphs**
   - Split complex queries across specialized nodes: `Router → [KB Researcher, Live MCP Researcher, Data/Math Analyst] → Fact-Check Verifier → Synthesizer`.

---

### D. Connectors & Ingestion Pipeline Scale

1. **Automated Data Connectors (`apps/api/src/modules/connectors` + `apps/worker`)**
   - Web crawler / sitemap / URL ingestion (`Playwright` or `httpx` + `trafilatura` / Readability in `apps/rag-service`).
   - OAuth / token sync connectors for **GitHub Repos**, **Notion**, **Confluence**, and **Google Drive** using BullMQ repeatable cron jobs.
   - Store `contentChecksum` (SHA-256) on `Document` so incremental syncs skip unchanged documents/chunks.
2. **Worker Reliability & DLQ**
   - Configure explicit BullMQ concurrency, exponential backoff, per-org job fair-queuing, and a **Dead-Letter Queue (DLQ) / Job Monitor** endpoint so admins can inspect and batch-retry failed ingestions.
3. **Pluggable Embedding Models**
   - Currently hardcoded to 384-dim `all-MiniLM-L6-v2` in `chroma_service.py` and `schema.prisma` (`vector(384)`). Support switching per-KB embedding providers (e.g., `BGE-M3` multilingual, OpenAI `text-embedding-3-small`) with dimension-aware collections.

---

### E. Enterprise Security, Auth & Multi-Tenancy

1. **Workspace API Keys & SDK**
   - Add an `ApiKey` table (prefix + SHA-256 hash + scopes + expiry) so external services, CI pipelines, and MCP clients can authenticate without user JWTs.
2. **Strict RBAC & Document ACLs**
   - Enforce `@Roles(UserRole.OWNER, UserRole.ADMIN)` on destructive routes (`DELETE /knowledge-bases/:id`, API key rotation, settings).
   - Add optional document-level visibility tags/roles (`ALLOWED_ROLES` / groups) filtered directly in Chroma metadata `where` and pgvector SQL `WHERE` clauses **before** chunks ever reach the LLM.
3. **Encrypted Workspace LLM Key Vault**
   - Allow admins to store org-wide provider keys encrypted with AES-256-GCM in PostgreSQL (`WorkspaceProviderConfig`) plus monthly USD budget caps per org (enforced via `UsageService` before invoking paid LLMs).
4. **Audit Logging**
   - Record immutable `AuditLog` entries for auth events, document uploads/deletes, queries, and evaluation runs.

---

### F. Frontend Product Growth (`apps/web`)

1. **Evaluation Studio Page (`/evaluations`)**
   - Expose the existing `POST /api/v1/evaluation/run` backend as a visual UI: upload JSON/CSV golden Q&A datasets, compare runs side-by-side (`Hybrid vs Vector-only`, `Standard vs Agentic`, `Claude vs Llama`), and inspect failing citations.
2. **Usage & Latency Analytics Dashboard (`/analytics`)**
   - Visualize `GET /api/v1/usage/summary` over time: daily tokens, USD spend by model, p50/p95 stage latencies (`rewrite`, `retrieval`, `rerank`, `llm`), and groundedness score distribution.
3. **Embeddable Chat Widget & Public Share Links**
   - Generate a scoped `<script>` snippet or read-only shareable KB portal so users can embed a Knowly Q&A widget onto internal docs or customer help centers.
4. **Prompt & Persona Templates per Knowledge Base**
   - Allow customizing system instructions, citation strictness, temperature, and default execution mode per Knowledge Base.

---

### G. Production DevOps & Observability

1. **Containerization (`Dockerfile`s + Full `docker-compose.prod.yml`)**
   - Multi-stage Dockerfiles for `apps/web`, `apps/api`, `apps/worker`, and `apps/rag-service` (with pre-baked FlashRank & ONNX/all-MiniLM weights so cold starts don't download models on every deploy).
2. **OpenTelemetry + Metrics**
   - Propagate `traceparent` / `X-Request-Id` across `web → api → worker → rag-service → postgres/chroma`, and expose `/metrics` (Prometheus) for queue depth, cache hit rate, vector latency, and LLM error rates.
3. **CI/CD Pipeline (`.github/workflows/ci.yml`)**
   - Automatically run on every PR: `pnpm build`, `pnpm typecheck`, `node --test packages/ai-core/dist/agents/agent-runner.test.js`, `pnpm --filter=api test`, and `pytest` in `apps/rag-service`.

