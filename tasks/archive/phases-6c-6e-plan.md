# Implementation Plan: Knowly Scale & Growth (Phases 6C–6E)

## Overview
Decomposes the remaining roadmap in [plan/SCALE_AND_GROWTH_ROADMAP.md](file:///home/saswatranjanmohanty/Desktop/personal%20projects/ai-projects/Knowly/plan/SCALE_AND_GROWTH_ROADMAP.md), [PHASE_6C_LANGGRAPH_AND_ANALYTICS_UI.md](file:///home/saswatranjanmohanty/Desktop/personal%20projects/ai-projects/Knowly/plan/PHASE_6C_LANGGRAPH_AND_ANALYTICS_UI.md), and [PHASE_6D_ENTERPRISE_AND_DEVOPS.md](file:///home/saswatranjanmohanty/Desktop/personal%20projects/ai-projects/Knowly/plan/PHASE_6D_ENTERPRISE_AND_DEVOPS.md) into small, vertically sliced, independently verifiable tasks. **Phases 6A and 6B are already complete.**

## Architecture Decisions
- **Vertical Slicing over Horizontal Layers:** Each task ships a complete working slice (schema/migration if needed → API service/controller → frontend/tests) so main stays deployable after every task.
- **Opt-In LangGraph Orchestration:** Retain the fast deterministic `AgentWorkflowRunner` (`packages/ai-core/src/agents/agent-runner.ts`) for standard agent runs; adopt `@langchain/langgraph` + `PostgresSaver` specifically for durable checkpointing and HITL tool approvals (`6C-5`, `6C-6`).
- **Pre-Retrieval ACL Security:** Document role restrictions (`allowedRoles`) are filtered in PostgreSQL & Chroma metadata **before** chunks ever enter `ContextBuilder` or LLM prompts (`6D-2`).
- **Safe Prisma Migrations:** Every schema change uses `pnpm --filter @knowly/database db:migrate` (additive migrations, never altering applied migration checksums).

## Dependency Graph

```text
Baseline (Phases 6A + 6B DONE)
 ├── Phase 6C: Product UI, Personas, Widget & LangGraph HITL
 │    ├── 6C-1 (KB Personas) ──► 6C-2 (Public Share & Embeddable Widget)
 │    ├── 6C-3 (EvaluationRun + /evaluations UI)  [parallelizable]
 │    ├── 6C-4 (Usage Timeseries + /analytics UI) [parallelizable]
 │    └── 6C-5 (LangGraph + PostgresSaver) ──► 6C-6 (HITL Interrupt + Resume UI)
 │
 ├── Phase 6D: Enterprise Hardening & Production DevOps
 │    ├── 6D-1 (@Roles RBAC) ──► 6D-2 (Pre-Retrieval Document ACLs)
 │    ├── 6D-3 (AES-256-GCM Key Vault) ──► 6D-4 (Monthly Budget Cap Guard)
 │    ├── 6D-5 (AuditLog + Explorer)              [parallelizable]
 │    ├── 6D-6 (BullMQ DLQ Monitor)               [parallelizable]
 │    └── 6D-7 (OTel + /metrics) ──► 6D-8 (Dockerfiles + Compose) ──► 6D-9 (GitHub CI)
 │
 └── Phase 6E: Extended Ingestion Ecosystem
      ├── 6E-1 (Pluggable Embedding Models per KB)
      └── 6E-2 (Notion / Google Drive Connectors)
```

## Task List

Tasks and checkpoints are tracked in detail in [tasks/todo.md](file:///home/saswatranjanmohanty/Desktop/personal%20projects/ai-projects/Knowly/tasks/todo.md).

### Phase 6C: Personas, Widget, Eval/Analytics UI & LangGraph
- [x] Task 6C-1: Per-KB Persona Prompt & Temperature Settings (M)
- [x] Task 6C-2: Public Share Token & Embeddable Chat Widget (M)
- [x] Task 6C-3: Persisted Evaluation Runs & `/evaluations` Studio UI (M)
- [x] Task 6C-4: Usage Timeseries, Stage Percentiles & `/analytics` UI (M)
- [x] Task 6C-5: LangGraph Durable Workflow Runner & `PostgresSaver` Checkpoints (M)
- [x] Task 6C-6: HITL Tool Approval Interrupt, `/rag/query/resume` & UI Card (M)

### Phase 6D: Enterprise Security, Audit & DevOps
- [x] Task 6D-1: Strict `@Roles` RBAC Decorator & Guard (S)
- [x] Task 6D-2: Pre-Retrieval Document-Level ACL Filtering (M)
- [x] Task 6D-3: AES-256-GCM Workspace Key Vault & Provider Fallback (M)
- [x] Task 6D-4: Monthly Workspace USD Budget Cap Guard (S)
- [x] Task 6D-5: Immutable `AuditLog` Recorder & Admin Query Endpoint (M)
- [x] Task 6D-6: BullMQ DLQ & Failed Job Monitor Endpoints (S)
- [x] Task 6D-7: OpenTelemetry `traceparent` Propagation & Prometheus `/metrics` (M)
- [x] Task 6D-8: Multi-Stage App Dockerfiles & `docker-compose.prod.yml` (M)
- [x] Task 6D-9: GitHub Actions CI Workflow (S)

### Phase 6E: Extended Ingestion Ecosystem
- [x] Task 6E-1: Per-KB Pluggable Embedding Model & Dimension-Aware Collections (M)
- [x] Task 6E-2: Notion & Google Drive Sync Connectors (M)

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Schema drift on custom pgvector SQL or new indexes | High | Always use additive `prisma migrate dev` and verify with `db:migrate:status` |
| `@langchain/langgraph` / Zod version mismatch in `ai-core` or `api` | Med | Keep LangGraph isolated behind an `AgentExecutionEngine` interface alongside `AgentWorkflowRunner` |
| Missing `VAULT_ENCRYPTION_KEY` in dev vs prod | High | Fail fast in `NODE_ENV=production` if unset; use documented dev fallback only in dev |
| Cold-start model downloads in Docker (`rag-service`) | Med | Pre-bake FlashRank & `all-MiniLM-L6-v2` weights during `apps/rag-service/Dockerfile` build |
| Public widget abuse on `/widget/[shareToken]` | High | Force `persistConversation: false`, read-only retrieval, and strict IP `@Throttle` |

## Open Questions
- Before starting **Task 6C-6 (HITL)**: Should approval prompts only gate external MCP tools (`mcp_*`), or also large batch operations?
- Before starting **Task 6D-8 (Dockerfiles)**: Target deployment platform (`Docker Compose` on VM, `ECS/Cloud Run`, or `Kubernetes`)?
- Before starting **Task 6E-1 (Pluggable Embeddings)**: Which second embedding provider should ship first (`OpenAI text-embedding-3-small`, `Ollama nomic-embed-text`, or `HuggingFace BGE-M3`)?

