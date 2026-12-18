# Knowly Microservices Decomposition Task Checklist

> Master blueprint: [microservices-migration-plan.md](file:///home/saswatranjanmohanty/.gemini/antigravity/brain/e50fd1e3-5b19-4bf1-ab0c-6bf934512b24/microservices-migration-plan.md)
> Execution plan & dependency graph: [tasks/plan.md](file:///home/saswatranjanmohanty/Desktop/personal%20projects/ai-projects/Knowly/tasks/plan.md)
> Previous completed Phases 6C–6E archive: [phases-6c-6e-todo.md](file:///home/saswatranjanmohanty/Desktop/personal%20projects/ai-projects/Knowly/tasks/archive/phases-6c-6e-todo.md)

---

# Phase M1: Shared Contracts, Security & Event Bus

## Task M1-1: Shared SSRF URL Guard & Internal Service DTOs (`@knowly/shared`)
**Description:** Promote SSRF URL/DNS validation out of `apps/api/src/modules/mcp/` into `@knowly/shared` and define typed internal HTTP contracts for service-to-service calls so extracted services never import code from each other.
**Acceptance criteria:**
- [x] `packages/shared/src/security/url-guard.ts` exports `assertSafeExternalUrl`, `assertSafeResolvedAddress`, and `assertSafeExternalUrlWithDns` with zero NestJS coupling (throwing typed error or configurable error factory).
- [x] `packages/shared/src/types/internal.types.ts` defines strict DTOs for internal auth verification, vault resolution, KB metadata lookup, document catalog lookup, and hybrid retrieval search.
- [x] `apps/api` connectors & MCP callers compile cleanly against `@knowly/shared` SSRF exports.
**Verification:**
- [x] Tests pass: `pnpm --filter @knowly/shared test && pnpm --filter=api test`
- [x] Build succeeds: `pnpm --filter @knowly/shared build && pnpm typecheck`
- [x] Manual check: Verify `grep -rn "mcp-url-guard" apps/` shows no cross-module SSRF coupling outside `@knowly/shared`.
**Dependencies:** None
**Files likely touched:**
- `packages/shared/src/security/url-guard.ts`
- `packages/shared/src/security/url-guard.test.ts`
- `packages/shared/src/types/internal.types.ts`
- `packages/shared/src/index.ts`
**Estimated scope:** Medium (4 files)

---

## Task M1-2: Internal Service Auth Guard & Trace Propagation (`@knowly/service-auth`)
**Description:** Create `@knowly/service-auth` to issue and verify HMAC/JWT internal identity headers (`x-internal-service-sig`, `x-org-id`, `x-user-id`, `x-user-role`, `x-request-id`, `traceparent`) injected by the Gateway and internal HTTP clients.
**Acceptance criteria:**
- [ ] `signInternalHeaders()` and `verifyInternalHeaders()` validate timestamp replay window (`<= 60s`), HMAC signature, and caller identity context.
- [ ] NestJS `InternalServiceGuard` rejects unsigned, expired, or tampered internal requests with `401/403`.
- [ ] Outbound `signedFetch()` helper preserves W3C `traceparent` & `x-request-id` across service hops.
**Verification:**
- [ ] Tests pass: `pnpm --filter @knowly/service-auth test` (covers valid signature, expired signature, tampered orgId/role)
- [ ] Build succeeds: `pnpm --filter @knowly/service-auth build && pnpm typecheck`
- [ ] Manual check: Inspect fail-closed check when `INTERNAL_SERVICE_SECRET` is unset in `NODE_ENV=production`.
**Dependencies:** None
**Files likely touched:**
- `packages/service-auth/package.json`
- `packages/service-auth/src/hmac-signer.ts`
- `packages/service-auth/src/internal-service.guard.ts`
- `packages/service-auth/src/hmac-signer.test.ts`
**Estimated scope:** Medium (4 files)

---

## Task M1-3: Typed Domain Event Bus (`@knowly/events`)
**Description:** Build `@knowly/events` on top of Redis Streams / BullMQ so services emit `audit.log`, `document.mutated`, and `rag.turn.completed` events asynchronously with automatic W3C `traceparent` propagation.
**Acceptance criteria:**
- [ ] Discriminated union `KnowlyDomainEvent` and Zod runtime validators cover `audit.log`, `document.mutated`, and `rag.turn.completed`.
- [ ] `DomainEventPublisher` enqueues validated events with `traceparent` metadata and retry backoff.
- [ ] `DomainEventSubscriber` runs idempotent consumer handlers with dead-letter error handling.
**Verification:**
- [ ] Tests pass: `pnpm --filter @knowly/events test` (validates schema enforcement and mock/in-memory or Redis publish-consume loop)
- [ ] Build succeeds: `pnpm --filter @knowly/events build && pnpm typecheck`
- [ ] Manual check: Confirm zero circular dependencies across `@knowly/*` packages.
**Dependencies:** Task M1-1
**Files likely touched:**
- `packages/events/package.json`
- `packages/events/src/event-contracts.ts`
- `packages/events/src/event-bus.ts`
- `packages/events/src/event-bus.test.ts`
**Estimated scope:** Medium (4 files)

---

## Checkpoint M1: Shared Packages Verified
- [ ] All tests pass across `@knowly/shared`, `@knowly/service-auth`, `@knowly/events`, `@knowly/ai-core`
- [ ] `pnpm typecheck && pnpm lint && pnpm build` succeeds with zero warnings/errors
- [ ] Review contract shapes with human before starting M2 database split

---

# Phase M2: Database-per-Service Schemas & Backfill

## Task M2-1: Provision 4 PostgreSQL Databases & Roles (`infra/postgres`)
**Description:** Add database initialization SQL and local env documentation creating `knowly_identity`, `knowly_knowledge`, `knowly_orchestrator`, and `knowly_analytics` (with `vector` extension in `knowly_knowledge` and dedicated `langgraph` schema in `knowly_orchestrator`).
**Acceptance criteria:**
- [ ] `infra/postgres/init-databases.sql` creates all 4 databases and least-privilege roles idempotently.
- [ ] `.env.example` documents `IDENTITY_DATABASE_URL`, `KNOWLEDGE_DATABASE_URL`, `ORCHESTRATOR_DATABASE_URL`, and `ANALYTICS_DATABASE_URL`.
- [ ] Connecting to `knowly_knowledge` verifies `CREATE EXTENSION IF NOT EXISTS vector;` succeeds.
**Verification:**
- [ ] Migration check: Run `init-databases.sql` against local Postgres (`psql`) cleanly twice (idempotency verified)
- [ ] Manual check: Confirm `psql -l` lists all 4 databases and separate roles cannot access foreign DBs.
**Dependencies:** None
**Files likely touched:**
- `infra/postgres/init-databases.sql`
- `.env.example`
- `docker-compose.prod.yml`
**Estimated scope:** Small (2-3 files)

---

## Task M2-2: Identity & Knowledge Prisma Schemas + Vector/FTS Indexes
**Description:** Create isolated Prisma schemas and initial migrations for `apps/identity-service` (`Organization`, `User`, `ApiKey`, `WorkspaceProviderConfig`, `AuditLog`) and `apps/knowledge-service` (`KnowledgeBase`, `Document`, `DocumentChunk`, `DataConnector`), including pgvector HNSW and English FTS GIN indexes.
**Acceptance criteria:**
- [ ] `apps/identity-service/prisma/schema.prisma` generates a dedicated client (`@prisma/identity-client`) and migrates cleanly against `IDENTITY_DATABASE_URL`.
- [ ] `apps/knowledge-service/prisma/schema.prisma` generates `@prisma/knowledge-client`, stores `organizationId` as indexed UUID string (no FK to `organizations`), and applies HNSW + GIN indexes via Prisma migration.
- [ ] Zero references to foreign domain tables exist in either schema.
**Verification:**
- [ ] Tests pass: Prisma client `db:generate` and `migrate status` pass for both services
- [ ] Build succeeds: Both clients compile under `tsc --noEmit`
- [ ] Manual check: Inspect SQL indexes (`idx_document_chunks_embedding_hnsw`, `idx_document_chunks_content_fts`) in `knowly_knowledge`.
**Dependencies:** Task M2-1
**Files likely touched:**
- `apps/identity-service/prisma/schema.prisma`
- `apps/identity-service/package.json`
- `apps/knowledge-service/prisma/schema.prisma`
- `apps/knowledge-service/package.json`
**Estimated scope:** Medium (4 files)

---

## Task M2-3: Orchestrator & Analytics Prisma Schemas (`UsageMetricEvent`)
**Description:** Create isolated Prisma schemas and initial migrations for `apps/rag-orchestrator` (`Conversation`, `ChatMessage`, `McpServerConnection`, `AgentApproval`, `AgentActionReceipt`) and `apps/analytics-service` (`EvaluationRun`, plus new denormalized `UsageMetricEvent` table).
**Acceptance criteria:**
- [ ] `apps/rag-orchestrator/prisma/schema.prisma` generates `@prisma/orchestrator-client` and applies cleanly to `ORCHESTRATOR_DATABASE_URL`.
- [ ] `apps/analytics-service/prisma/schema.prisma` generates `@prisma/analytics-client` with `UsageMetricEvent` indexed on `(organizationId, occurredAt)` and `(knowledgeBaseId, occurredAt)`.
- [ ] Zero cross-DB foreign keys exist in either schema.
**Verification:**
- [ ] Tests pass: Prisma `db:generate` and `migrate status` pass for `rag-orchestrator` and `analytics-service`
- [ ] Build succeeds: Both generated clients pass `tsc --noEmit`
- [ ] Manual check: Confirm `UsageMetricEvent` covers all fields required by `UsageSummaryDTO` and `UsageTimeseriesDTO`.
**Dependencies:** Task M2-1
**Files likely touched:**
- `apps/rag-orchestrator/prisma/schema.prisma`
- `apps/rag-orchestrator/package.json`
- `apps/analytics-service/prisma/schema.prisma`
- `apps/analytics-service/package.json`
**Estimated scope:** Medium (4 files)

---

## Task M2-4: Idempotent Database Split & `UsageMetricEvent` Backfill Script
**Description:** Implement an idempotent migration script copying existing records from legacy `knowly_db` into the 4 new databases (`identity`, `knowledge`, `orchestrator`, `analytics`) and backfilling `UsageMetricEvent` from assistant `chat_messages`.
**Acceptance criteria:**
- [ ] Re-running the script produces identical row counts (`upsert`/`skipDuplicates`) without duplicating records or embeddings.
- [ ] Script verifies source vs. target row counts per table and exits non-zero on mismatch.
- [ ] Existing `vector(384)` embeddings copy intact into `knowly_knowledge.document_chunks`.
**Verification:**
- [ ] Tests pass: Unit test on transform/backfill mapper + dry-run parity check against local DB
- [ ] Build succeeds: `tsx scripts/migrate-split-databases.ts --verify-only` exits 0
- [ ] Manual check: Spot-check migrated KB vectors, Vault encrypted keys, and `UsageSummary` totals match legacy `knowly_db`.
**Dependencies:** Task M2-2, Task M2-3
**Files likely touched:**
- `scripts/migrate-split-databases.ts`
- `scripts/migrate-split-databases.spec.ts`
**Estimated scope:** Small (2 files)

---

## Checkpoint M2: Isolated Schemas & Backfill Verified
- [ ] All 4 service PostgreSQL databases migrated (`prisma migrate status` green on all 4)
- [ ] Parity check confirms 100% row count match between legacy `knowly_db` and split databases
- [ ] Review database cutover readiness before starting M3 extraction

---

# Phase M3: Strangler Fig Service Extraction

## Task M3-1: API Gateway Reverse Proxy & Edge Auth (`apps/gateway`)
**Description:** Create `apps/gateway` listening on `:4000` to route `/api/v1/*` requests seamlessly with edge rate limiting, W3C `traceparent` injection, unbuffered SSE streaming, and `/api/v1/health` aggregation (initially proxying unextracted routes to legacy `apps/api`).
**Acceptance criteria:**
- [ ] Routes `/api/v1/*` cleanly by service prefix without requiring any URL change in `apps/web`.
- [ ] Passes through `text/event-stream` (`POST /rag/query/stream`, `/rag/query/resume`, `/widget/:shareToken/query/stream`) chunk-by-chunk with zero buffering delay.
- [ ] Validates JWT / `kn_live_*` key on protected routes and attaches signed internal headers (`@knowly/service-auth`).
**Verification:**
- [ ] Tests pass: Gateway route-matching, SSE pass-through, and auth-header forwarding tests pass (`pnpm --filter gateway test`)
- [ ] Build succeeds: `pnpm --filter gateway build && pnpm typecheck`
- [ ] Manual check: Point `apps/web` to Gateway `:4000` and verify health + SSE streaming work cleanly.
**Dependencies:** Task M1-2
**Files likely touched:**
- `apps/gateway/package.json`
- `apps/gateway/src/main.ts`
- `apps/gateway/src/proxy/route-table.ts`
- `apps/gateway/src/proxy/proxy.spec.ts`
**Estimated scope:** Medium (4 files)

---

## Task M3-2: Extract `apps/identity-service` (`:4001`) + Internal Auth/Vault RPC + Audit Consumer
**Description:** Extract `AuthModule`, `VaultModule`, and `AuditModule` into `apps/identity-service`, add internal RPC endpoints (`/internal/auth/verify`, `/internal/vault/resolve`), attach the `audit.log` Redis/BullMQ subscriber, and switch Gateway routing for `/auth`, `/vault`, `/audit-logs`.
**Acceptance criteria:**
- [ ] `POST /api/v1/auth/*`, `/api/v1/vault/*`, and `/api/v1/audit-logs/*` serve strictly from `knowly_identity` DB via Gateway `:4000`.
- [ ] `POST /internal/auth/verify` and `POST /internal/vault/resolve` require valid `InternalServiceGuard` signature.
- [ ] Published `audit.log` events persist asynchronously into `identity-service` `AuditLog` table.
**Verification:**
- [ ] Tests pass: `pnpm --filter identity-service test` (auth, AES-256-GCM vault, RBAC, internal RPC, audit consumer)
- [ ] Build succeeds: `pnpm --filter identity-service build && pnpm typecheck`
- [ ] Manual check: Login, rotate Key Vault provider key, and view Audit Explorer in `apps/web`.
**Dependencies:** Task M1-2, Task M1-3, Task M2-2, Task M3-1
**Files likely touched:**
- `apps/identity-service/src/main.ts`
- `apps/identity-service/src/app.module.ts`
- `apps/identity-service/src/modules/internal/internal.controller.ts`
- `apps/identity-service/src/modules/audit/audit.consumer.ts`
- `apps/gateway/src/proxy/route-table.ts`
**Estimated scope:** Medium (5 files)

---

## Task M3-3: Extract `apps/knowledge-service` (`:4002`) Public Routes & Storage
**Description:** Extract `KnowledgeBaseModule`, `DocumentModule`, `ConnectorsModule`, `StorageModule`, and `QueueModule` into `apps/knowledge-service` backed exclusively by `knowly_knowledge` DB and MinIO/S3, publishing `audit.log` and `document.mutated` events via `@knowly/events`.
**Acceptance criteria:**
- [ ] `/api/v1/knowledge-bases/*`, `/documents/*`, `/connectors/*`, `/queues/*` serve from `knowledge-service` behind Gateway.
- [ ] `ConnectorsModule` imports SSRF guards strictly from `@knowly/shared`, never from `apps/api`.
- [ ] Deleting a document emits `document.mutated` event and deletes vectors cleanly without importing `RagCacheService`.
**Verification:**
- [ ] Tests pass: `pnpm --filter knowledge-service test` (KB CRUD, roles guard, connector validation, doc deletion event emission)
- [ ] Build succeeds: `pnpm --filter knowledge-service build && pnpm typecheck`
- [ ] Manual check: Create KB, upload file, and list documents via Gateway `:4000`.
**Dependencies:** Task M1-1, Task M1-3, Task M2-2, Task M3-1
**Files likely touched:**
- `apps/knowledge-service/src/main.ts`
- `apps/knowledge-service/src/app.module.ts`
- `apps/knowledge-service/src/modules/document/document.service.ts`
- `apps/knowledge-service/src/modules/connectors/connectors.service.ts`
- `apps/gateway/src/proxy/route-table.ts`
**Estimated scope:** Medium (5 files)

---

## Task M3-4: Fold Ingestion/Connector Workers & Internal Retrieval RPC into `knowledge-service`
**Description:** Move `apps/worker` ingestion & GitHub/Web connector BullMQ consumers into `knowledge-service` (reading ONLY `knowly_knowledge` DB) and expose internal HTTP RPCs (`/internal/retrieval/search`, `/internal/knowledge-bases/resolve`, `/internal/documents/catalog`) protected by `InternalServiceGuard`.
**Acceptance criteria:**
- [ ] Worker consumers run using `@prisma/knowledge-client`, publish `document.mutated` upon completion, and no longer import `@knowly/database`.
- [ ] `POST /internal/retrieval/search` enforces `allowedRoles` document ACLs before calling Python `rag-service` and pgvector HNSW/FTS hybrid fusion.
- [ ] `GET /internal/knowledge-bases/resolve` returns KB config + `publicShareToken` validation cleanly for orchestrator & widget requests.
**Verification:**
- [ ] Tests pass: `pnpm --filter knowledge-service test` (includes GitHub code-ingestion, ACL filtering, and retrieval RPC tests)
- [ ] Build succeeds: `pnpm --filter knowledge-service build && pnpm typecheck`
- [ ] Manual check: Upload a PDF and verify worker transitions status `PENDING → EXTRACTING → INDEXED` on `knowly_knowledge`.
**Dependencies:** Task M3-3
**Files likely touched:**
- `apps/knowledge-service/src/worker.main.ts`
- `apps/knowledge-service/src/workers/ingestion.processor.ts`
- `apps/knowledge-service/src/workers/connector-sync.processor.ts`
- `apps/knowledge-service/src/modules/internal/internal-retrieval.controller.ts`
- `apps/knowledge-service/src/modules/retrieval/vector-store.service.ts`
**Estimated scope:** Medium (5 files)

---

## Checkpoint M3-A: Identity & Knowledge Services Live Behind Gateway
- [ ] `identity-service` (`:4001`) and `knowledge-service` (`:4002`) pass all unit & integration tests
- [ ] Upload, ingestion, connectors, auth, vault, and audit flows work end-to-end through Gateway `:4000`
- [ ] Zero cross-DB imports exist in `identity-service` or `knowledge-service`

---

## Task M3-5: Extract `apps/analytics-service` (`:4004`) & Async Usage Projection
**Description:** Extract `UsageModule` and `EvaluationModule` into `apps/analytics-service`, subscribe to `rag.turn.completed` events to populate `UsageMetricEvent`, point `EvaluationService` at `rag-orchestrator` HTTP endpoints, and route `/evaluation` & `/usage` at Gateway.
**Acceptance criteria:**
- [ ] `GET /api/v1/usage/summary` & `/usage/timeseries` query strictly `knowly_analytics.usage_metric_events` (zero reads from `chat_messages`).
- [ ] `EvaluationService` executes test cases by calling `RAG_ORCHESTRATOR_URL` over signed internal/Gateway HTTP rather than in-process `RagService` calls.
- [ ] Consuming duplicate or repeated `rag.turn.completed` events respects message/turn ID idempotency.
**Verification:**
- [ ] Tests pass: `pnpm --filter analytics-service test` (timeseries aggregation, eval runner with mocked HTTP orchestrator, event ingestion)
- [ ] Build succeeds: `pnpm --filter analytics-service build && pnpm typecheck`
- [ ] Manual check: Open `/analytics` and `/evaluations` in `apps/web` behind Gateway `:4000`.
**Dependencies:** Task M1-2, Task M1-3, Task M2-3, Task M3-1
**Files likely touched:**
- `apps/analytics-service/src/main.ts`
- `apps/analytics-service/src/app.module.ts`
- `apps/analytics-service/src/modules/usage/usage-events.consumer.ts`
- `apps/analytics-service/src/modules/evaluation/evaluation.service.ts`
- `apps/gateway/src/proxy/route-table.ts`
**Estimated scope:** Medium (5 files)

---

## Task M3-6: Extract `apps/rag-orchestrator` (`:4003`) Core RAG, Cache Sync & Conversations
**Description:** Extract `RagService`, `RagCacheService`, `ConversationService`, and `WidgetController` into `apps/rag-orchestrator` (`knowly_orchestrator` DB), replacing local Prisma KB/Vault/Document queries with resilient HTTP clients (using `@knowly/ai-core` `CircuitBreaker`) calling `knowledge-service` & `identity-service`.
**Acceptance criteria:**
- [ ] Standard `POST /api/v1/rag/query`, `/rag/query/stream`, `/rag/conversations`, and `/widget/:shareToken/query/stream` run end-to-end with zero reads to `knowly_identity` or `knowly_knowledge` DBs.
- [ ] Downstream HTTP clients wrap calls in `CircuitBreaker` + `withRetry` + `withTimeout`.
- [ ] Subscribes to `document.mutated` to invalidate `RagCacheService` Redis keys and emits `rag.turn.completed` & `audit.log` events after each turn.
**Verification:**
- [ ] Tests pass: `pnpm --filter rag-orchestrator test` (Standard RAG, semantic cache invalidation, budget enforcement, downstream circuit breaker failure handling)
- [ ] Build succeeds: `pnpm --filter rag-orchestrator build && pnpm typecheck`
- [ ] Manual check: Run Standard RAG chat & public `/widget/[shareToken]` via Gateway `:4000` and confirm `UsageMetricEvent` updates in Analytics.
**Dependencies:** Task M2-3, Task M3-2, Task M3-4, Task M3-5
**Files likely touched:**
- `apps/rag-orchestrator/src/main.ts`
- `apps/rag-orchestrator/src/app.module.ts`
- `apps/rag-orchestrator/src/clients/knowledge-rpc.client.ts`
- `apps/rag-orchestrator/src/clients/identity-rpc.client.ts`
- `apps/rag-orchestrator/src/modules/rag/rag.service.ts`
**Estimated scope:** Medium (5 files)

---

## Task M3-7: Move Agent HITL, Deep Research & MCP into `rag-orchestrator` & Retire Legacy `apps/api`
**Description:** Complete `rag-orchestrator` extraction by wiring `AgentWorkflowService` (`PostgresSaver`, `AgentApproval`, `AgentActionReceipt`), `DeepResearchService`, and `McpModule` (using `@knowly/shared` SSRF guard + `knowledge-service` catalog/retrieval RPC), route `/rag`, `/widget`, `/mcp` at Gateway, and delete legacy `apps/api` & `apps/worker`.
**Acceptance criteria:**
- [ ] Agentic CRAG, LangGraph HITL `interrupt()` + `/rag/query/resume` idempotency, Deep Research mode, and MCP server/client all pass behind Gateway `:4000`.
- [ ] Legacy `apps/api` and `apps/worker` directories are cleanly removed from the workspace.
- [ ] Zero code across `apps/*` references legacy monolithic `@knowly/database` package.
**Verification:**
- [ ] Tests pass: `pnpm --filter rag-orchestrator test` + `@knowly/ai-core test` + `pytest -v`
- [ ] Build succeeds: `pnpm lint && pnpm typecheck && pnpm build`
- [ ] Manual check: Verify `Agentic` HITL approve/deny and `Deep Research` mode end-to-end in Studio UI.
**Dependencies:** Task M3-6
**Files likely touched:**
- `apps/rag-orchestrator/src/modules/rag/agent-workflow.service.ts`
- `apps/rag-orchestrator/src/modules/rag/deep-research.service.ts`
- `apps/rag-orchestrator/src/modules/mcp/mcp-client.service.ts`
- `apps/gateway/src/proxy/route-table.ts`
- Delete: `apps/api/`, `apps/worker/`
**Estimated scope:** Medium (5 entries)

---

## Checkpoint M3-B: Full Microservices Traffic Live Behind Gateway
- [ ] All 4 domain microservices + API Gateway + Python `rag-service` running cleanly with zero shared-DB queries
- [ ] Standard, Agentic HITL, Deep Research, Connectors, MCP, Widget, Evaluations, Analytics, and Audit verified via Gateway `:4000`
- [ ] Legacy `apps/api` and `apps/worker` retired

---

# Phase M4: Production Hardening, Observability & CI/CD

## Task M4-1: Per-Service Health Probes, Prometheus Federation & Cross-Service Tracing
**Description:** Standardize `/api/v1/health/live` & `/api/v1/health/ready`, Prometheus `/metrics`, and W3C `traceparent` logging across `gateway`, `identity-service`, `knowledge-service`, `rag-orchestrator`, and `analytics-service`.
**Acceptance criteria:**
- [ ] Gateway `/api/v1/health` aggregates readiness of all 4 Node services + Python `rag-service` and reports degraded status cleanly when any dependency fails.
- [ ] Single incoming `traceparent` header propagates from Gateway → `rag-orchestrator` → `knowledge-service` → `rag-service` and Redis event consumers.
- [ ] Each service exposes `/api/v1/metrics` cleanly for Prometheus scraping.
**Verification:**
- [ ] Tests pass: Cross-service traceparent header propagation test + Gateway health aggregation test
- [ ] Build succeeds: `pnpm build && pnpm typecheck`
- [ ] Manual check: Inspect logs during a single Deep Research request and trace the same Trace ID across all 4 hops.
**Dependencies:** Task M3-7
**Files likely touched:**
- `apps/gateway/src/health/health.controller.ts`
- `packages/service-auth/src/observability/http-metrics.middleware.ts`
- `apps/*/src/modules/health/`
**Estimated scope:** Medium (4-5 files)

---

## Task M4-2: Service Dockerfiles & `docker-compose.prod.yml` Stack Verification
**Description:** Add minimal multi-stage production Dockerfiles for `gateway`, `identity-service`, `knowledge-service` (+ worker mode), `rag-orchestrator`, and `analytics-service`, and update `docker-compose.prod.yml` with isolated DB URLs and healthchecks.
**Acceptance criteria:**
- [ ] Every microservice builds its own minimal multi-stage container image cleanly.
- [ ] `docker-compose.prod.yml` wires Postgres init SQL (`4` DBs), Redis, MinIO, ChromaDB, Python `rag-service`, and all `5` TypeScript containers with healthcheck `depends_on`.
- [ ] Only `gateway` (`4000`) and `web` (`3000`) need public host port exposure by default.
**Verification:**
- [ ] Build succeeds: `docker compose -f docker-compose.prod.yml build` succeeds cleanly
- [ ] E2E check: Smoke curl flow (register → create KB → query → `/usage/summary`) passes against containerized stack
- [ ] Manual check: Confirm individual service containers have no credentials for sibling databases in their env.
**Dependencies:** Task M4-1
**Files likely touched:**
- `apps/gateway/Dockerfile`
- `apps/identity-service/Dockerfile`
- `apps/knowledge-service/Dockerfile`
- `apps/rag-orchestrator/Dockerfile`
- `apps/analytics-service/Dockerfile`
- `docker-compose.prod.yml`
**Estimated scope:** Medium (5-6 files)

---

## Task M4-3: Update GitHub Actions CI & Clean Up Deprecated `@knowly/database`
**Description:** Update `.github/workflows/ci.yml` to run lint, typecheck, build, Prisma generate, and unit tests for every microservice and package, and remove the retired `packages/database` directory cleanly.
**Acceptance criteria:**
- [ ] CI generates Prisma clients and runs test suites for `gateway`, `identity-service`, `knowledge-service`, `rag-orchestrator`, `analytics-service`, `@knowly/*`, and `rag-service`.
- [ ] Obsolete `packages/database` is deleted from workspace with zero dangling references in `package.json`, `turbo.json`, or `tsconfig` files.
- [ ] Clean git status and passing monorepo verification gate.
**Verification:**
- [ ] Tests pass: All `@knowly/*`, 5 service test suites, and Python `pytest -v` pass with zero failures
- [ ] Build succeeds: `pnpm lint && pnpm typecheck && pnpm build` passes cleanly
- [ ] Manual check: Inspect `.github/workflows/ci.yml` job graph for parallel execution.
**Dependencies:** Task M4-2
**Files likely touched:**
- `.github/workflows/ci.yml`
- `pnpm-workspace.yaml`
- `package.json`
- Delete: `packages/database/`
**Estimated scope:** Small (3-4 entries)

---

## Checkpoint M4: Microservices Migration Complete
- [ ] All 17 tasks (M1-1 through M4-3) verified and checked off
- [ ] Database-per-Service isolation, API Gateway routing, async event streams, and containerized CI verified
- [ ] Walkthrough summary updated in artifacts
