# Knowly Task Breakdown Checklist (Phases 6C–6E)

> Master plan: [tasks/plan.md](file:///home/saswatranjanmohanty/Desktop/personal%20projects/ai-projects/Knowly/tasks/plan.md)
> Baseline already completed: **Phases 6A & 6B**

---

# Phase 6C: Personas, Widget, Evaluation/Analytics UI & LangGraph

## Task 6C-1: Per-KB Persona Prompt & Temperature Settings
**Description:** Allow workspace members to configure a custom `systemPrompt` and `defaultTemperature` per Knowledge Base so RAG and Agent responses adapt to each KB's domain tone without editing code.
**Acceptance criteria:**
- [x] `KnowledgeBase` has optional `systemPrompt` (`@db.Text`) and `defaultTemperature` (`Float? @default(0.2)`) persisted via Prisma migration.
- [x] `PATCH /api/v1/knowledge-bases/:id` updates persona fields and `RagService` / `AgentWorkflowService` prepend `kb.systemPrompt` when present.
- [x] Studio KB settings form in `KnowledgeSidebar` lets users edit & save persona prompt + temperature.
**Verification:**
- [x] Tests pass: `pnpm --filter=api test` (assert custom `systemPrompt` reaches LLM messages)
- [x] Build succeeds: `pnpm build && pnpm typecheck && pnpm lint`
- [x] Migration check: `pnpm --filter @knowly/database db:migrate:status`
**Dependencies:** None
**Files likely touched:**
- `packages/database/prisma/schema.prisma`
- `packages/shared/src/types/index.ts`
- `apps/api/src/modules/knowledge-base/knowledge-base.service.ts`
- `apps/api/src/modules/rag/rag.service.ts`
- `apps/web/src/components/studio/knowledge-sidebar.tsx`
**Estimated scope:** Medium (5 files)

---

## Task 6C-2: Public Share Token & Embeddable Chat Widget
**Description:** Add an opt-in `publicShareToken` on `KnowledgeBase`, a strictly rate-limited read-only public widget query route, and a standalone `/widget/[shareToken]` Next.js route + copyable `<iframe>` snippet.
**Acceptance criteria:**
- [x] Users can generate or revoke a `publicShareToken` via `POST/DELETE /api/v1/knowledge-bases/:id/share-token`.
- [x] `POST /api/v1/widget/:shareToken/query/stream` streams grounded answers using only that KB's documents (`persistConversation: false`, strict `@Throttle`).
- [x] Visiting `/widget/[shareToken]` without authentication renders a clean minimal chat interface.
**Verification:**
- [x] Tests pass: `pnpm --filter=api test` (invalid/revoked token returns 404; no auth needed for valid token)
- [x] Build succeeds: `pnpm build && pnpm typecheck`
- [ ] Manual check: Open `/widget/<token>` in an unauthenticated browser tab and send a query
**Dependencies:** Task 6C-1
**Files likely touched:**
- `packages/database/prisma/schema.prisma`
- `apps/api/src/modules/rag/widget.controller.ts`
- `apps/api/src/modules/knowledge-base/knowledge-base.controller.ts`
- `apps/web/src/app/widget/[shareToken]/page.tsx`
**Estimated scope:** Medium (4 files)

---

## Checkpoint: After Tasks 6C-1 & 6C-2
- [x] All unit tests pass (`pnpm --filter=api test`)
- [x] Zero type/lint/build errors (`pnpm lint && pnpm typecheck && pnpm build`)
- [ ] Verified KB persona & unauthenticated `/widget/[token]` end-to-end

---

## Task 6C-3: Persisted Evaluation Runs & `/evaluations` Studio UI
**Description:** Persist runs from the existing `EvaluationService` into PostgreSQL (`EvaluationRun`) and build a `/evaluations` Studio page for importing test cases and comparing Context Recall, Citation Accuracy, Groundedness, and Latency across runs.
**Acceptance criteria:**
- [x] `EvaluationRun` Prisma model stores summary metrics and `resultsJson`; `GET /api/v1/evaluation/runs` and `GET /api/v1/evaluation/runs/:id` return org-scoped history.
- [x] `/evaluations` allows adding/importing JSON test cases, choosing Standard vs Agentic mode, and running `POST /api/v1/evaluation/run`.
- [x] UI renders side-by-side historical run comparison and expandable per-case pass/fail citation breakdown.
**Verification:**
- [x] Tests pass: `pnpm --filter=api test` (`evaluation.service.spec.ts`)
- [x] Build succeeds: `pnpm build && pnpm typecheck && pnpm lint`
- [ ] Manual check: Run a 2-case evaluation on `/evaluations` and reload page to verify persistence
**Dependencies:** None
**Files likely touched:**
- `packages/database/prisma/schema.prisma`
- `apps/api/src/modules/evaluation/evaluation.service.ts`
- `apps/api/src/modules/evaluation/evaluation.controller.ts`
- `apps/web/src/app/evaluations/page.tsx`
- `apps/web/src/components/studio/studio-header.tsx`
**Estimated scope:** Medium (5 files)

---

## Task 6C-4: Usage Timeseries, Stage Percentiles & `/analytics` Dashboard
**Description:** Extend `UsageModule` with daily token/cost timeseries, per-model breakdowns, and p50/p95 stage latency queries (`queryRewriteMs`, `retrievalMs`, `rerankMs`, `latencyMs`), and surface them in `/analytics`.
**Acceptance criteria:**
- [x] `GET /api/v1/usage/timeseries?knowledgeBaseId=&days=30` returns daily buckets, `byModel` totals, and p50/p95 stage latencies scoped by `organizationId`.
- [x] `/analytics` page renders dark telemetry cards, model cost breakdown table, and stage latency percentiles.
- [x] Navigation link in `StudioHeader` connects cleanly to `/analytics`.
**Verification:**
- [x] Tests pass: `pnpm --filter=api test` (`usage.service.spec.ts`)
- [x] Build succeeds: `pnpm build && pnpm typecheck && pnpm lint`
- [ ] Manual check: Open `/analytics` after running 2 queries and verify updated charts/tables
**Dependencies:** None
**Files likely touched:**
- `packages/shared/src/types/index.ts`
- `apps/api/src/modules/usage/usage.service.ts`
- `apps/api/src/modules/usage/usage.controller.ts`
- `apps/web/src/app/analytics/page.tsx`
- `apps/web/src/components/studio/studio-header.tsx`
**Estimated scope:** Medium (5 files)

---

## Checkpoint: After Tasks 6C-3 & 6C-4
- [x] `pnpm lint && pnpm typecheck && pnpm build` clean
- [x] All NestJS + Python + `ai-core` tests pass
- [ ] `/evaluations` and `/analytics` render live PostgreSQL metrics in browser

---

## Task 6C-5: LangGraph Durable Workflow Runner & `PostgresSaver` Checkpoints
**Description:** Introduce an opt-in `@langchain/langgraph` graph runner (`Plan -> Tools -> CRAG Grade -> Reformulate -> Synthesize`) backed by `PostgresSaver` checkpoints using `thread_id = conversationId` so interrupted workflows survive restarts.
**Acceptance criteria:**
- [x] `LangGraphWorkflowRunner` in `packages/ai-core` compiles and runs the CRAG state graph with typed `Annotation.Root` state.
- [x] Graph checkpoints persist into PostgreSQL (`PostgresSaver`) when `durable: true` is passed on `RagQueryDto`.
- [x] Existing `AgentWorkflowRunner` unit tests and standard agent behavior remain unchanged when `durable` is unset/false.
**Verification:**
- [x] Tests pass: `node --test packages/ai-core/dist/agents/*.test.js` & `pnpm --filter=api test`
- [ ] Build succeeds: `pnpm build && pnpm typecheck`
- [ ] Manual check: Run a `durable: true` agent query and verify checkpoint rows in PostgreSQL
**Dependencies:** None
**Files likely touched:**
- `packages/ai-core/package.json`
- `packages/ai-core/src/agents/langgraph-runner.ts`
- `packages/ai-core/src/agents/langgraph-runner.test.ts`
- `apps/api/src/modules/rag/agent-workflow.service.ts`
- `apps/api/src/modules/rag/rag.dto.ts`
**Estimated scope:** Medium (5 files)

---

## Task 6C-6: HITL Tool Approval Interrupt, `/rag/query/resume` & Studio Approval Card
**Description:** Pause LangGraph execution via `interrupt()` before calling approval-gated external MCP tools, stream an `approval_required` SSE event to Studio, and resume execution via `POST /api/v1/rag/query/resume`.
**Acceptance criteria:**
- [x] External MCP tools marked `requiresApproval: true` pause graph execution and emit `{ type: 'approval_required', threadId, toolName, toolArgs }`.
- [x] `POST /api/v1/rag/query/resume` resumes the checkpointed thread with `{ approved: boolean }` and streams remaining tokens/citations.
- [x] `AgentTracePanel` renders Approve / Deny buttons for pending tool calls.
**Verification:**
- [x] Tests pass: `node --test packages/ai-core/dist/agents/langgraph-runner.test.js` (interrupt + resume scenario)
- [x] Build succeeds: `pnpm build && pnpm typecheck && pnpm lint`
- [ ] Manual check: Trigger an approval-gated MCP tool in Studio, click Approve, and observe completion
**Dependencies:** Task 6C-5
**Files likely touched:**
- `packages/shared/src/types/index.ts`
- `apps/api/src/modules/rag/rag.controller.ts`
- `apps/api/src/modules/rag/agent-workflow.service.ts`
- `apps/web/src/hooks/use-rag-chat.ts`
- `apps/web/src/components/studio/agent-trace-panel.tsx`
**Estimated scope:** Medium (5 files)

---

## Checkpoint: Phase 6C Complete
- [x] `pnpm lint && pnpm typecheck && pnpm build` pass with 0 errors
- [x] All unit & Python tests pass
- [ ] Personas, Widget, `/evaluations`, `/analytics`, and LangGraph HITL verified E2E

---

# Phase 6D: Enterprise Security, Key Vault, Audit & Production DevOps

## Task 6D-1: Strict `@Roles` RBAC Decorator & Guard
**Description:** Enforce workspace `UserRole` (`OWNER`, `ADMIN`, `MEMBER`, `VIEWER`) permissions across destructive and administrative API routes while keeping `VIEWER` strictly read-only.
**Acceptance criteria:**
- [ ] `@Roles(...roles)` decorator + `RolesGuard` reject unauthorized roles with HTTP `403 Forbidden`.
- [ ] `DELETE /knowledge-bases/:id`, `POST/DELETE /auth/api-keys`, and Vault endpoints require `OWNER` or `ADMIN`.
- [ ] `POST /documents/upload` and `DELETE /documents/:id` require `OWNER`, `ADMIN`, or `MEMBER`.
**Verification:**
- [ ] Tests pass: `pnpm --filter=api test` (`roles.guard.spec.ts`)
- [ ] Build succeeds: `pnpm build && pnpm typecheck`
**Dependencies:** None
**Files likely touched:**
- `apps/api/src/modules/auth/roles.decorator.ts`
- `apps/api/src/modules/auth/roles.guard.ts`
- `apps/api/src/modules/knowledge-base/knowledge-base.controller.ts`
- `apps/api/src/modules/document/document.controller.ts`
- `apps/api/src/modules/auth/api-key.controller.ts`
**Estimated scope:** Small (5 small decorator/controller touches)

---

## Task 6D-2: Pre-Retrieval Document-Level ACL Filtering
**Description:** Add `allowedRoles String[]` to `Document` and filter restricted documents in `RagService.retrieveChunks` **before** ChromaDB/pgvector results ever enter `ContextBuilder` or LLM prompts.
**Acceptance criteria:**
- [ ] `Document.allowedRoles` defaults to `["OWNER", "ADMIN", "MEMBER", "VIEWER"]` via Prisma migration and is configurable on upload/update.
- [ ] `RagService.retrieveChunks` resolves permitted `documentIds` for the caller's `workspace.role` and enforces them in both ChromaDB and PostgreSQL queries.
- [ ] A `VIEWER` never receives chunks or citations from an `ADMIN`-only document.
**Verification:**
- [ ] Tests pass: `pnpm --filter=api test` (ACL filter tests in `rag.service.spec.ts`)
- [ ] Build succeeds: `pnpm build && pnpm typecheck`
- [ ] Migration check: `pnpm --filter @knowly/database db:migrate:status`
**Dependencies:** Task 6D-1
**Files likely touched:**
- `packages/database/prisma/schema.prisma`
- `apps/api/src/modules/document/document.service.ts`
- `apps/api/src/modules/rag/rag.service.ts`
- `apps/api/src/modules/rag/rag.controller.ts`
**Estimated scope:** Medium (4 files)

---

## Checkpoint: After Tasks 6D-1 & 6D-2
- [ ] `pnpm --filter=api test` passes including RBAC & pre-retrieval ACL tests
- [ ] `pnpm --filter @knowly/database db:migrate:status` shows zero drift

---

## Task 6D-3: AES-256-GCM Encrypted Workspace Key Vault
**Description:** Store organization-wide LLM provider API keys encrypted with AES-256-GCM in PostgreSQL (`WorkspaceProviderConfig`) so workspace members do not have to configure personal `localStorage` keys.
**Acceptance criteria:**
- [ ] `CryptoVaultService` encrypts/decrypts secrets using `VAULT_ENCRYPTION_KEY` (fails loudly if missing in `NODE_ENV=production`) and never returns plaintext keys in GET responses.
- [ ] `GET/PUT/DELETE /api/v1/vault/provider` (`OWNER`/`ADMIN` only) manages org provider keys, returning masked key suffixes (`sk-...9a2f`).
- [ ] `RagService.resolveLLMProvider()` falls back cleanly: UI override → decrypted Org Vault → env / `MockAIProvider`.
**Verification:**
- [ ] Tests pass: `pnpm --filter=api test` (`crypto-vault.service.spec.ts`)
- [ ] Build succeeds: `pnpm build && pnpm typecheck`
**Dependencies:** Task 6D-1
**Files likely touched:**
- `packages/database/prisma/schema.prisma`
- `apps/api/src/modules/vault/crypto-vault.service.ts`
- `apps/api/src/modules/vault/vault.controller.ts`
- `apps/api/src/modules/vault/vault.module.ts`
- `apps/api/src/modules/rag/rag.service.ts`
**Estimated scope:** Medium (5 files)

---

## Task 6D-4: Monthly Workspace USD Budget Cap Guard
**Description:** Enforce an optional `monthlyBudgetUsd` on `WorkspaceProviderConfig` by checking `UsageService.getSummary(orgId, 30)` prior to dispatching paid LLM queries.
**Acceptance criteria:**
- [ ] When org 30-day `estimatedCostUsd >= monthlyBudgetUsd` and provider is not `mock`, API throws HTTP `402` / `403` with a clear budget-exceeded message.
- [ ] `MockAIProvider` requests remain unrestricted.
**Verification:**
- [ ] Tests pass: `pnpm --filter=api test` (budget exceeded vs within budget assertions)
- [ ] Build succeeds: `pnpm build && pnpm typecheck`
**Dependencies:** Task 6D-3
**Files likely touched:**
- `apps/api/src/modules/vault/vault.controller.ts`
- `apps/api/src/modules/rag/rag.service.ts`
- `apps/api/src/modules/rag/agent-workflow.service.ts`
**Estimated scope:** Small (3 files)

---

## Checkpoint: After Tasks 6D-3 & 6D-4
- [ ] Vault encryption round-trip & budget cap unit tests pass
- [ ] `pnpm build && pnpm typecheck && pnpm lint` clean

---

## Task 6D-5: Immutable `AuditLog` Recorder & Explorer Endpoint
**Description:** Persist immutable `AuditLog` entries for auth, API key lifecycle, KB/document mutations, Vault changes, and evaluations, tagged with `X-Request-Id`.
**Acceptance criteria:**
- [ ] `AuditLog` Prisma model indexed on `[organizationId, createdAt]`.
- [ ] `AuditService.record(...)` logs actions cleanly without blocking primary requests; `GET /api/v1/audit-logs` (`OWNER`/`ADMIN` only) returns paginated logs.
**Verification:**
- [ ] Tests pass: `pnpm --filter=api test` (`audit.service.spec.ts`)
- [ ] Build succeeds: `pnpm build && pnpm typecheck`
**Dependencies:** Task 6D-1
**Files likely touched:**
- `packages/database/prisma/schema.prisma`
- `apps/api/src/modules/audit/audit.service.ts`
- `apps/api/src/modules/audit/audit.controller.ts`
- `apps/api/src/modules/audit/audit.module.ts`
**Estimated scope:** Medium (4 files)

---

## Task 6D-6: BullMQ DLQ & Failed Job Monitor Endpoints
**Description:** Expose admin endpoints to inspect BullMQ queue counts (`waiting`, `active`, `completed`, `failed`), view failed ingestion/connector stack traces, and batch-retry failed jobs.
**Acceptance criteria:**
- [ ] `GET /api/v1/queues/status` returns counts + latest failed jobs for `document-ingestion` and `connector-sync`.
- [ ] `POST /api/v1/queues/retry-failed` (`OWNER`/`ADMIN` only) requeues failed jobs cleanly.
**Verification:**
- [ ] Tests pass: `pnpm --filter=api test` (`queue-monitor.controller.spec.ts`)
- [ ] Build succeeds: `pnpm build && pnpm typecheck`
**Dependencies:** Task 6D-1
**Files likely touched:**
- `apps/api/src/modules/queue/queue-monitor.controller.ts`
- `apps/api/src/modules/queue/queue.module.ts`
**Estimated scope:** Small (2 files)

---

## Checkpoint: After Tasks 6D-5 & 6D-6
- [ ] `pnpm --filter=api test` passes
- [ ] Audit log and BullMQ queue monitor endpoints verified via Swagger / curl

---

## Task 6D-7: OpenTelemetry `traceparent` Propagation & Prometheus `/metrics`
**Description:** Expose Prometheus metrics (`GET /metrics`) in `apps/api` for HTTP latency, RAG cache hit/miss ratios, and LLM errors, and propagate W3C `traceparent` alongside `X-Request-Id` to `apps/rag-service`.
**Acceptance criteria:**
- [ ] `GET /metrics` returns valid Prometheus exposition format with `knowly_rag_cache_hits_total` and `http_request_duration_seconds`.
- [ ] `VectorStoreService` forwards `x-request-id` and `traceparent` headers to Python `apps/rag-service`.
**Verification:**
- [ ] Build succeeds: `pnpm build && pnpm typecheck`
- [ ] Manual check: `curl http://localhost:4000/metrics` outputs Prometheus metrics after 1 RAG query
**Dependencies:** None
**Files likely touched:**
- `apps/api/package.json`
- `apps/api/src/modules/metrics/metrics.module.ts`
- `apps/api/src/modules/rag/vector-store.service.ts`
- `apps/rag-service/app/main.py`
**Estimated scope:** Medium (4 files)

---

## Task 6D-8: Multi-Stage App Dockerfiles & `docker-compose.prod.yml`
**Description:** Containerize `web`, `api`, `worker`, and `rag-service` (pre-baking FlashRank and `all-MiniLM-L6-v2` weights during build) with a full `docker-compose.prod.yml` stack.
**Acceptance criteria:**
- [ ] Multi-stage `Dockerfile`s exist for `apps/web`, `apps/api`, `apps/worker`, and `apps/rag-service`.
- [ ] `docker-compose.prod.yml` wires `postgres (pgvector:pg16)`, `redis`, `minio`, `chroma`, `rag-service`, `api`, `worker`, and `web` with healthchecks.
**Verification:**
- [ ] Manual check: `docker compose -f docker-compose.prod.yml config` validates cleanly and images build without errors
**Dependencies:** None
**Files likely touched:**
- `apps/api/Dockerfile`
- `apps/worker/Dockerfile`
- `apps/web/Dockerfile`
- `apps/rag-service/Dockerfile`
- `docker-compose.prod.yml`
**Estimated scope:** Medium (5 files)

---

## Task 6D-9: GitHub Actions CI Pipeline
**Description:** Automate lint, typecheck, build, NestJS unit tests, `ai-core` tests, and Python `pytest` on every pull request and push to `main`.
**Acceptance criteria:**
- [ ] `.github/workflows/ci.yml` installs pnpm + Node 22 + Python 3.12 dependencies cleanly and runs `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm --filter=api test`, `node --test packages/ai-core/dist/agents/agent-runner.test.js`, and `.venv/bin/pytest -v`.
**Verification:**
- [ ] Manual check: Validate YAML syntax and run identical command sequence locally
**Dependencies:** None
**Files likely touched:**
- `.github/workflows/ci.yml`
**Estimated scope:** Small (1 file)

---

## Checkpoint: Phase 6D Complete
- [ ] `pnpm lint && pnpm typecheck && pnpm build` pass with 0 errors
- [ ] All NestJS + `ai-core` + Python tests pass
- [ ] `/metrics`, Dockerfiles, and CI workflow validated

---

# Phase 6E: Extended Ingestion Ecosystem

## Task 6E-1: Per-KB Pluggable Embedding Model & Dimension-Aware Collections
**Description:** Allow Knowledge Bases to specify an `embeddingProvider` / `embeddingModel` (e.g. `local/all-MiniLM-L6-v2` 384-dim or `openai/text-embedding-3-small` 1536-dim) with collection isolation in ChromaDB and dimension-aware queries.
**Acceptance criteria:**
- [ ] `KnowledgeBase` stores `embeddingProvider`, `embeddingModel`, and `embeddingDimensions` (defaulting to `local` / `384` for full backwards compatibility).
- [ ] `apps/rag-service` `/embed` and `/process-document` support routing to the KB's configured embedding model and store into model-tagged Chroma collections.
**Verification:**
- [ ] Tests pass: `cd apps/rag-service && .venv/bin/pytest -v` + `pnpm --filter=api test`
- [ ] Build succeeds: `pnpm build && pnpm typecheck`
**Dependencies:** Task 6D-3 (for workspace API keys when using OpenAI embeddings)
**Files likely touched:**
- `packages/database/prisma/schema.prisma`
- `apps/rag-service/app/services/chroma_service.py`
- `apps/rag-service/app/api/v1/router.py`
- `apps/api/src/modules/knowledge-base/knowledge-base.service.ts`
**Estimated scope:** Medium (4 files)

---

## Task 6E-2: Notion & Google Drive Sync Connectors
**Description:** Extend `ConnectorType` and `connector-sync.processor.ts` to support Notion database/page sync and Google Drive folder sync alongside existing `WEB_URL`, `SITEMAP`, and `GITHUB` connectors, keeping recursive block/HTML-to-Markdown extraction and chunking in Python `apps/rag-service` (`apps/worker` only orchestrates scheduling & checksum diffing).
**Acceptance criteria:**
- [ ] `ConnectorType` includes `NOTION` and `GOOGLE_DRIVE` with Zod/DTO validation for their config tokens/folder IDs.
- [ ] Heavy content extraction & Markdown normalization for Notion/Drive runs in Python `apps/rag-service`; `connector-sync.processor.ts` preserves `contentChecksum` deduplication and updates `DataConnector.lastSyncAt`.
**Verification:**
- [ ] Tests pass: `cd apps/rag-service && .venv/bin/pytest -v`, `pnpm --filter=api test`, & worker sync tests with mocked responses
- [ ] Build succeeds: `pnpm build && pnpm typecheck && pnpm lint`
**Dependencies:** Phase 6B (`connector-sync.processor.ts`)
**Files likely touched:**
- `packages/shared/src/enums/index.ts`
- `apps/rag-service/app/services/web_extractor.py` (or dedicated `connector_extractor.py`) & `app/api/v1/router.py`
- `apps/api/src/modules/connectors/connectors.service.ts`
- `apps/worker/src/processors/connector-sync.processor.ts`
**Estimated scope:** Medium (4 files)

---

## Checkpoint: Full Roadmap Complete
- [ ] All tasks in Phases 6C, 6D, and 6E checked off
- [ ] `pnpm lint && pnpm typecheck && pnpm build` pass with 0 errors
- [ ] Full API, `ai-core`, Python `pytest`, and browser E2E suites verified

