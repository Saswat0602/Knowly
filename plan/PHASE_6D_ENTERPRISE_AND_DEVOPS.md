# Phase 6D Implementation Plan: Enterprise RBAC, Key Vault, Audit Logs & Production DevOps

> **Goal:** Harden Knowly for production multi-tenant enterprise deployment with role-based permissions, chunk-level document ACLs, encrypted server-side LLM key vault + budgets, audit trails, OpenTelemetry/Prometheus observability, Dockerfiles, and CI/CD.

**Prerequisites:** Phases 6A–6C (or can be executed independently prior to production launch).

---

## 1. Architecture Overview

```mermaid
flowchart LR
    PR["GitHub PR"] --> CI[".github/workflows/ci.yml<br/>lint · typecheck · build · tests"]
    Req["Inbound Request"] --> Guard["Auth + RolesGuard (@Roles)"]
    Guard --> Budget["BudgetCapGuard (UsageService)"]
    Budget --> ACL["Pre-Retrieval ACL Filter (Chroma where + SQL WHERE)"]
    Req --> OTel["OpenTelemetry Trace + /metrics (Prometheus)"]
    Req --> Audit["Immutable AuditLog"]
```

---

## 2. Sub-Phase Breakdown & Exact Deliverables

### Step 1 — Strict RBAC & Document-Level ACLs (`packages/database`, `apps/api`, `apps/rag-service`)
Currently `UserRole` (`OWNER`, `ADMIN`, `MEMBER`, `VIEWER`) exists on `User`, but routes do not enforce role checks or restrict sensitive documents per role.

1. **Prisma Schema (`packages/database/prisma/schema.prisma`)**:
   - Add `allowedRoles String[] @default(["OWNER", "ADMIN", "MEMBER", "VIEWER"]) @map("allowed_roles")` to `Document`.
   - Update migration cleanly via `pnpm --filter @knowly/database db:migrate`.
2. **RBAC Guards (`apps/api/src/modules/auth/`)**:
   - Create `roles.decorator.ts` (`@Roles(...roles: UserRole[])`) and `roles.guard.ts`.
   - Apply `@Roles(UserRole.OWNER, UserRole.ADMIN)` on destructive/admin routes: `DELETE /knowledge-bases/:id`, `POST /auth/api-keys`, `DELETE /auth/api-keys/:id`, and Vault config endpoints.
   - Apply `@Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MEMBER)` on `POST /documents/upload` and `DELETE /documents/:id` (`VIEWER` is strictly read-only).
3. **Pre-Retrieval Document ACL Filtering**:
   - Pass caller `workspace.role` into `RagService.retrieveChunks` and `VectorStoreService.search`.
   - Filter in **PostgreSQL** (`allowedRoles`) and store `allowed_roles` metadata in **ChromaDB** (or resolve permitted `documentIds` first from Postgres for the active `knowledgeBaseId` + `workspace.role` and pass as `documentIds` filter into ChromaDB & SQL) **before** any chunk enters `ContextBuilder` or LLM prompts!

---

### Step 2 — Encrypted Workspace Key Vault & Org Budget Caps (`packages/database`, `apps/api`)
Allow admins to configure workspace-wide LLM API keys safely on the server instead of requiring each team member to paste keys into `localStorage`.

1. **Prisma Schema**:
   - Add `WorkspaceProviderConfig` (`id`, `organizationId @unique`, `provider`, `model`, `encryptedApiKey`, `iv`, `authTag`, `monthlyBudgetUsd Float?`, `updatedAt`).
2. **Backend (`apps/api/src/modules/vault/`)**:
   - `crypto-vault.service.ts` — AES-256-GCM encrypt/decrypt using `process.env.VAULT_ENCRYPTION_KEY` (32-byte key; fail loudly in `NODE_ENV=production` if missing). Never returns plaintext keys in API GET responses (returns masked suffix e.g. `sk-...9a2f`).
   - Update `RagService.resolveLLMProvider()`: Priority order = (1) explicit user override in UI if allowed, (2) decrypted `WorkspaceProviderConfig` for `organizationId`, (3) env defaults / `MockAIProvider`.
   - Check `UsageService.getSummary(orgId, 30)` against `monthlyBudgetUsd` before calling paid providers; throw `402 Payment Required` / `403` cleanly when an org exceeds its monthly budget.

---

### Step 3 — Immutable Audit Logs & BullMQ Queue Monitor (`packages/database`, `apps/api`)
Provide enterprise compliance visibility and admin tools for failed ingestion jobs.

1. **Prisma Schema**:
   - Add `AuditLog` model (`id`, `organizationId`, `userId?`, `actorType`, `action`, `resourceType`, `resourceId?`, `requestId?`, `metadata Json?`, `createdAt`, indexed by `[organizationId, createdAt]`).
2. **Audit Module (`apps/api/src/modules/audit/`)**:
   - Record actions on auth login/register, API key creation/revocation, KB create/delete, document upload/delete, vault changes, and evaluation runs, tagging each with `req.headers['x-request-id']`.
   - Expose `GET /api/v1/audit-logs` (`ADMIN`/`OWNER` only, paginated).
3. **Queue & DLQ Monitor (`apps/api/src/modules/queue/`)**:
   - Expose `GET /api/v1/queues/status` (waiting/active/completed/failed counts + recent failed jobs with error stack) and `POST /api/v1/queues/retry-failed` (`ADMIN`/`OWNER` only).

---

### Step 4 — OpenTelemetry, Prometheus `/metrics`, Dockerfiles & CI/CD
Make Knowly deployable with a single command and automatically tested on every commit.

1. **Observability (`apps/api`, `apps/rag-service`)**:
   - Add `prom-client` in `apps/api` exposing `GET /metrics` (HTTP request duration histogram, RAG cache hit/miss counter, BullMQ job status gauge, LLM provider error counter).
   - Wire OpenTelemetry (`@opentelemetry/sdk-node`, `opentelemetry-instrumentation-fastapi`) propagating `traceparent` alongside `X-Request-Id`.
2. **Production Containerization**:
   - Add multi-stage `Dockerfile`s:
     - `apps/api/Dockerfile`
     - `apps/worker/Dockerfile`
     - `apps/web/Dockerfile` (`next build` standalone output)
     - `apps/rag-service/Dockerfile` (pre-downloading `all-MiniLM-L6-v2` ONNX + FlashRank `ms-marco-TinyBERT-L-2-v2` weights during image build for zero cold-start downloads)
   - Add `docker-compose.prod.yml` orchestrating `postgres (pgvector:pg16)`, `redis:7-alpine`, `minio`, `chroma`, `rag-service`, `api`, `worker`, and `web`.
3. **CI/CD (`.github/workflows/ci.yml`)**:
   - Run on push/PR: `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm --filter=api test`, `node --test packages/ai-core/dist/agents/agent-runner.test.js`, and `pytest` in `apps/rag-service`.

---

## 3. Verification Plan

1. **Security & Isolation Tests**:
   - `roles.guard.spec.ts`: verify `VIEWER` gets `403` on upload/delete and cannot retrieve chunks from `ADMIN`-restricted documents.
   - `crypto-vault.service.spec.ts`: verify AES-256-GCM round-trip encryption and budget cap enforcement.
2. **Container & Metrics Smoke Check**:
   - `docker compose -f docker-compose.prod.yml build` succeeds cleanly.
   - `GET http://localhost:4000/metrics` returns Prometheus counters for cache hits/misses and HTTP latencies.
   - CI workflow YAML passes actionlint / dry syntax verification.

