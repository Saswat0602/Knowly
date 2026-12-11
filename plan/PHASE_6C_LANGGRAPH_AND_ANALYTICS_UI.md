# Phase 6C Implementation Plan: LangGraph Checkpoints/HITL, Analytics/Eval Studio & Embeddable Widget

> **Goal:** Upgrade Agentic workflows with durable LangGraph state checkpointing + Human-in-the-Loop (HITL) approvals, surface existing Evaluation & Usage backends in rich Studio pages, and enable per-KB personas + embeddable chat widgets.

**Prerequisites:** Phase 6A (complete) and Phase 6B (MCP Client recommended for HITL tool approvals).

---

## 1. Architecture Overview

```mermaid
flowchart TD
    User["User Query / Resume Action"] --> API["NestJS AgentWorkflowService"]
    API --> LG["LangGraphRunner (@langchain/langgraph)"]
    LG --> Checkpointer["PostgresSaver (langgraph_checkpoints)"]
    LG -->|"Read-only tools (KB search, math)"| AutoExec["Execute Immediately"]
    LG -->|"Mutating MCP tools"| Interrupt["interrupt() -> SSE approval_required"]
    Interrupt --> UI["Studio Approval Card (Approve / Reject)"]
    UI -->|"POST /rag/agent/resume"| API
```

---

## 2. Sub-Phase Breakdown & Exact Deliverables

### Step 1 — Durable LangGraph Workflows & HITL (`packages/ai-core`, `apps/api`, `apps/web`)
Keep `AgentWorkflowRunner` for fast stateless CRAG runs, and introduce an opt-in **Durable LangGraph Runner** when checkpointing or HITL approvals are needed.

1. **Dependencies**:
   - `pnpm --filter=@knowly/ai-core add @langchain/langgraph @langchain/core`
   - `pnpm --filter=api add @langchain/langgraph-checkpoint-postgres pg` (or a clean Prisma/pg checkpointer wrapper targeting existing PostgreSQL `:5433`).
2. **`packages/ai-core/src/agents/langgraph-runner.ts`**:
   - Define typed `Annotation.Root` graph state (`query`, `history`, `steps`, `citations`, `pendingApproval`, `reformulations`, `answer`).
   - Nodes: `planNode` → `toolsNode` (checks `tool.requiresApproval`: triggers `interrupt(...)` if true) → `gradeEvidenceNode` (CRAG conditional edge to `reformulateNode` or `synthesizeNode`).
   - Use `thread_id = conversationId` so interrupted or disconnected runs resume seamlessly.
3. **API & Shared Types (`packages/shared`, `apps/api`)**:
   - Extend `RagStreamEvent` in `packages/shared/src/types/index.ts` with `{ type: 'approval_required'; threadId: string; toolName: string; toolArgs: Record<string, unknown>; stepId: string }`.
   - Add `POST /api/v1/rag/query/resume` in `RagController` accepting `{ conversationId, approved: boolean, editedArgs?: Record<string, unknown> }` and streaming the resumed graph execution via SSE.
4. **Frontend UI (`apps/web`)**:
   - Render an inline **Tool Approval Card** inside `AgentTracePanel` whenever `approval_required` arrives, with **Approve & Continue** / **Deny** buttons calling `/rag/query/resume`.

---

### Step 2 — Persisted Evaluation Runs & Evaluation Studio UI (`/evaluations`)
Backend `POST /api/v1/evaluation/run` already exists (`apps/api/src/modules/evaluation/`), but runs aren't persisted and there is no UI.

1. **Prisma Schema & Backend (`packages/database`, `apps/api`)**:
   - Add `EvaluationRun` model (`id`, `knowledgeBaseId`, `organizationId`, `name`, `modelUsed`, `executionMode`, `totalCases`, `passed`, `avgContextRecall`, `avgCitationAccuracy`, `avgGroundednessScore`, `avgLatencyMs`, `resultsJson Json`, `createdAt`).
   - Update `EvaluationService.runSuite` to persist runs and add `GET /api/v1/evaluation/runs?knowledgeBaseId=` and `GET /api/v1/evaluation/runs/:id`.
2. **Frontend Page (`apps/web/src/app/evaluations/page.tsx`)**:
   - Interactive test-case editor + JSON/CSV bulk dataset import.
   - Run evaluation across Standard vs. Agentic mode and different models.
   - History table + side-by-side metric comparison cards (Context Recall, Citation Accuracy, Groundedness, Latency) and per-case pass/fail inspection.

---

### Step 3 — Usage & Stage Latency Analytics Dashboard (`/analytics`)
Backend `GET /api/v1/usage/summary` already returns aggregate totals; expand it for time-series observability.

1. **Backend (`apps/api/src/modules/usage/`)**:
   - Add `GET /api/v1/usage/timeseries?knowledgeBaseId=&days=30` returning daily buckets (`date`, `messages`, `totalTokens`, `estimatedCostUsd`), model breakdown (`GROUP BY model_used`), and percentile latency metrics (`PERCENTILE_CONT(0.5 / 0.95)` for `query_rewrite_ms`, `retrieval_ms`, `rerank_ms`, `latency_ms`).
2. **Frontend Page (`apps/web/src/app/analytics/page.tsx`)**:
   - Clean dark dashboard using `oryn-ui/card` + `oryn-ui/table` / `oryn-ui/chart` showing daily spend, token volume by model, p50/p95 retrieval vs. rerank vs. LLM breakdown, and groundedness distribution.
   - Add subtle navigation links (`Studio`, `Evaluations`, `Analytics`, `Docs`) in `StudioHeader`.

---

### Step 4 — Per-KB Personas & Embeddable Chat Widget (`packages/database`, `apps/api`, `apps/web`)
Allow teams to customize each Knowledge Base's assistant behavior and embed it externally.

1. **Prisma Schema**:
   - Add `systemPrompt String? @db.Text @map("system_prompt")`, `defaultTemperature Float? @default(0.2) @map("default_temperature")`, and `publicShareToken String? @unique @map("public_share_token")` to `KnowledgeBase`.
2. **Backend**:
   - Inject `kb.systemPrompt` (when set) into `RagService` / `AgentWorkflowService` system instructions.
   - Add scoped public widget query endpoint (`POST /api/v1/widget/:shareToken/query/stream`, strictly read-only, rate-limited per IP, returns only grounded answers + citations for that KB).
3. **Frontend**:
   - KB Persona settings modal in `KnowledgeSidebar` + standalone minimal `/widget/[shareToken]` route + copyable `<iframe />` / `<script>` embed snippet.

---

## 3. Verification Plan

1. **Unit & Graph Tests**:
   - `langgraph-runner.test.ts`: verify checkpoint save, `interrupt()` pause on approval-gated tool, and `resume` continuation.
   - `evaluation.service.spec.ts` & `usage.service.spec.ts`: verify persisted `EvaluationRun` and daily timeseries SQL aggregations.
2. **Browser Verification (Chrome DevTools)**:
   - Run an evaluation suite from `/evaluations` and verify persisted scorecards render.
   - Inspect `/analytics` charts and stage latency percentiles.
   - Open `/widget/[shareToken]` in an incognito/unauthenticated context and verify read-only streaming chat works.
3. **Build & Lint**: `pnpm build && pnpm typecheck && pnpm lint && pnpm --filter=api test`.

