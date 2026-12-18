# Implementation Plan: Knowly Microservices Decomposition

> Historical completed roadmap (Phases 6C–6E) is archived in [phases-6c-6e-plan.md](file:///home/saswatranjanmohanty/Desktop/personal%20projects/ai-projects/Knowly/tasks/archive/phases-6c-6e-plan.md).

## Overview
Decomposes [microservices-migration-plan.md](file:///home/saswatranjanmohanty/.gemini/antigravity/brain/e50fd1e3-5b19-4bf1-ab0c-6bf934512b24/microservices-migration-plan.md) into 17 small/medium, vertically verifiable tasks across 4 Strangler Fig phases to evolve Knowly from a shared-database NestJS monolith (`apps/api` + `apps/worker`) into 4 domain microservices (`identity-service`, `knowledge-service`, `rag-orchestrator`, `analytics-service`), an API Gateway (`apps/gateway`), and the existing Python AI Engine (`apps/rag-service`) with strict Database-per-Service ownership.

## Architecture Decisions
- **Database-per-Service Isolation:** Eliminate cross-app SQL and shared `@knowly/database` ORM models. Each TypeScript service owns its own Prisma schema (`knowly_identity`, `knowly_knowledge`, `knowly_orchestrator`, `knowly_analytics`), with UUID references (`organizationId`, `knowledgeBaseId`, `userId`) instead of cross-DB foreign keys.
- **API Gateway Preservation:** Keep frontend (`apps/web`) URL contracts unchanged (`/api/v1/*`) behind `apps/gateway` (`:4000`) with zero-buffered SSE proxying (`proxy_buffering off` / stream pass-through), edge rate limiting, and signed internal identity headers.
- **Async Domain Event Bus (`@knowly/events`):** Use Redis Streams / BullMQ on the existing Redis 7 cluster for eventual consistency (`audit.log`, `document.mutated`, `rag.turn.completed`) with W3C `traceparent` propagation.
- **Resilient Service-to-Service RPC:** Protect synchronous downstream HTTP calls (`rag-orchestrator` → `knowledge-service` / `identity-service`) with HMAC service auth (`@knowly/service-auth`) and `@knowly/ai-core` `CircuitBreaker` + `withRetry` + `withTimeout`.

## Dependency Graph

```text
Phase M1: Shared Foundations (parallelizable after shared contracts)
 ├── Task M1-1: Shared SSRF Guard & Internal RPC DTOs (@knowly/shared)
 ├── Task M1-2: Internal Service Auth Guard & Trace Headers (@knowly/service-auth)
 └── Task M1-3: Redis Streams / BullMQ Event Bus (@knowly/events)
        │
        ▼
Phase M2: Database-per-Service Schemas & Backfill (sequential migrations)
 ├── Task M2-1: Provision 4 PostgreSQL Databases & Roles
 ├── Task M2-2: Identity & Knowledge Prisma Schemas + HNSW/GIN Migrations
 ├── Task M2-3: Orchestrator & Analytics Prisma Schemas (incl. UsageMetricEvent)
 └── Task M2-4: Idempotent Data Copy & Usage Backfill Script
        │
        ▼
Phase M3: Strangler Fig Service Extraction
 ├── Task M3-1: API Gateway Reverse Proxy & Edge Auth (:4000)
 ├── Task M3-2: Extract identity-service (:4001) + Vault RPC + Audit Consumer
 ├── Task M3-3: Extract knowledge-service (:4002) Public API & Storage
 ├── Task M3-4: Fold Ingestion/Connector Workers + Retrieval RPC into knowledge-service
 ├── Task M3-5: Extract analytics-service (:4004) + UsageMetricEvent Consumer
 ├── Task M3-6: Extract rag-orchestrator (:4003) Standard RAG, Cache & Conversations
 └── Task M3-7: Migrate Agent HITL, Deep Research & MCP into rag-orchestrator + Retire apps/api
        │
        ▼
Phase M4: Production Ops, Observability & CI/CD
 ├── Task M4-1: Per-Service Readiness Probes, Prometheus Federation & Trace Tests
 ├── Task M4-2: Multi-Stage Dockerfiles & Full Compose Verification
 └── Task M4-3: Update GitHub Actions CI & Retire Deprecated Monolith Packages
```

## Task List

Detailed acceptance criteria, files, dependencies, and verification commands live in [tasks/todo.md](file:///home/saswatranjanmohanty/Desktop/personal%20projects/ai-projects/Knowly/tasks/todo.md).

### Phase M1: Shared Contracts, Security & Event Bus
- [x] Task M1-1: Shared SSRF URL Guard & Internal Service DTOs (`@knowly/shared`) (M)
- [ ] Task M1-2: Internal Service Auth Guard & Trace Propagation (`@knowly/service-auth`) (M)
- [ ] Task M1-3: Typed Domain Event Bus (`@knowly/events`) (M)

### Checkpoint M1: Shared Packages Verified

### Phase M2: Database-per-Service Split & Backfill
- [ ] Task M2-1: Provision 4 PostgreSQL Databases & Roles (`infra/postgres`) (S)
- [ ] Task M2-2: Identity & Knowledge Prisma Schemas + Vector/FTS Indexes (M)
- [ ] Task M2-3: Orchestrator & Analytics Prisma Schemas (`UsageMetricEvent`) (M)
- [ ] Task M2-4: Idempotent Database Split & Usage Backfill Script (S)

### Checkpoint M2: Isolated Schemas & Backfill Verified

### Phase M3: Strangler Fig Service Extraction
- [ ] Task M3-1: API Gateway Reverse Proxy & Edge Auth (`apps/gateway`) (M)
- [ ] Task M3-2: Extract `apps/identity-service` (`:4001`) + Internal Auth/Vault RPC + Audit Consumer (M)
- [ ] Task M3-3: Extract `apps/knowledge-service` (`:4002`) Public Routes & MinIO Storage (M)
- [ ] Task M3-4: Move Ingestion/Connector Workers & Internal Retrieval RPC into `knowledge-service` (M)

### Checkpoint M3-A: Identity & Knowledge Services Live Behind Gateway

- [ ] Task M3-5: Extract `apps/analytics-service` (`:4004`) & Async Usage Projection (M)
- [ ] Task M3-6: Extract `apps/rag-orchestrator` (`:4003`) Core RAG, Cache Sync & Conversations (M)
- [ ] Task M3-7: Move Agent HITL, Deep Research & MCP into `rag-orchestrator` & Retire Legacy `apps/api` (M)

### Checkpoint M3-B: Full Microservices Traffic Live Behind Gateway

### Phase M4: Production Hardening, Observability & CI/CD
- [ ] Task M4-1: Per-Service Readiness Probes, Prometheus Federation & Cross-Service Tracing (M)
- [ ] Task M4-2: Service Dockerfiles & `docker-compose.prod.yml` Stack Verification (M)
- [ ] Task M4-3: Update GitHub Actions CI & Clean Up Deprecated `@knowly/database` (S)

### Checkpoint M4: Microservices Migration Complete

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Cross-service latency spikes on RAG queries (`rag-orchestrator` → `knowledge-service` → `rag-service`) | Med | Reuse persistent HTTP keep-alive connections, single internal retrieval call returning chunks + KB settings, and wrap with `@knowly/ai-core` `CircuitBreaker` + Redis cache |
| SSE token stream buffering at API Gateway | High | Enforce `proxy_buffering off` / unbuffered pass-through streaming and run dedicated SSE smoke tests in M3-1 and M3-6 |
| Eventual consistency lag on `AuditLog` or `UsageMetricEvent` | Low | Use durable Redis/BullMQ queues with retries/DLQ (`@knowly/events`) and surface queue lag metrics in M4-1 |
| Tenant isolation bypass on internal service endpoints | High | Require HMAC-signed `InternalServiceGuard` on every `/internal/*` route with explicit `organizationId` & `x-user-role` assertion |
| Schema migration failures across 4 separate databases | High | Dedicated `prisma migrate deploy` per service + idempotent backfill test against local Docker/Postgres in M2-4 |

## Open Questions
- **API Gateway Tech:** NGINX/Caddy with edge auth subrequest **vs.** lightweight Node/Fastify Gateway (`apps/gateway`).
- **Database Isolation Level:** 4 separate physical PostgreSQL DBs (`knowly_identity`, `knowly_knowledge`, `knowly_orchestrator`, `knowly_analytics`) **vs.** 4 isolated schemas on the existing Postgres instance.
- **Event Bus Broker:** Existing Redis Streams/BullMQ **vs.** standalone NATS JetStream / RabbitMQ container.
