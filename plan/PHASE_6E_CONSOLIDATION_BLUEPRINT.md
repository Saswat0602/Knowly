# Phase 6E Implementation Blueprint: Consolidation from Archived AI/Agent Projects into Knowly

> **Goal:** Capture every unique, production-worthy capability from the 4 retired/archived projects (`mcp-agent-platform`, `research-agent`, `RepoSage`, `TraceLens`) and map each directly into **Knowly's** existing Turborepo architecture—without duplicating anything Knowly already implements.

**Context & Overlap Baseline (Already Built in Knowly — Do NOT Re-Implement):**
Knowly (`apps/api`, `apps/worker`, `apps/rag-service`, `apps/web`, `packages/ai-core`, `packages/database`, `packages/shared`, `packages/ui`) already supersedes the retired repos in:
- **Multi-provider LLM gateway** (`packages/ai-core/src/providers/factory.ts`): Anthropic, OpenAI, Google Gemini, Groq, OpenRouter, custom OpenAI-compatible (Ollama/vLLM/LMStudio), and Mock.
- **Hybrid RAG & Caching** (`apps/api/src/modules/rag/rag.service.ts`, `rag-cache.service.ts`, `apps/rag-service/`): Two-tier Redis exact + semantic (`>= 0.96`) cache, ChromaDB + pgvector HNSW + PostgreSQL FTS with RRF fusion (`fuseHybridResults`), FlashRank ONNX cross-encoder + lexical boost reranking, heading-aware structural + parent-child chunking, and RapidOCR PDF/DOCX/web Markdown extraction.
- **Two-Way MCP Integration** (`apps/api/src/modules/mcp/`): Streamable HTTP MCP Server (`/api/v1/mcp`) with scoped Workspace API Keys (`kn_live_...`), and MCP Client (`McpClientService`) for Streamable HTTP & SSE external servers wired into `AgentWorkflowService`.
- **Automated Connectors & Telemetry** (`apps/api/src/modules/connectors/`, `apps/worker/src/processors/connector-sync.processor.ts`, `apps/api/src/modules/evaluation/`, `apps/api/src/modules/usage/`): Web URL, Sitemap, and GitHub Markdown sync with SHA-256 `contentChecksum` deduplication, plus Evaluation & Usage APIs.

---

## 1. Consolidation Matrix (What to Port vs. What to Drop)

| Source Project | Unique Capability Worth Porting | Target Location in Knowly | Alignment with Existing Plans | Priority |
|---|---|---|---|---|
| `research-agent` | `CircuitBreaker`, `withRetry`, `withTimeout`, `RateLimiter` & automatic LLM fallback chain | `packages/ai-core/src/resilience/`, `apps/api/src/modules/rag/` | Hardens existing providers & `RagService` | **P0** |
| `research-agent` | Deterministic citation pruning (`verifyReportCitations`) + prompt-injection isolation tags | `packages/ai-core/src/rag/citation-verifier.ts`, `packages/ai-core/src/agents/` | Upgrades `computeGroundednessScore` | **P0** |
| `research-agent` + `mcp-agent-platform` | Hardened SSRF filter (IPv6 ULA/link-local, IPv4 zero/broadcast, `.local`/`.internal`/metadata, DNS rebinding guard) | `apps/api/src/modules/mcp/mcp-url-guard.ts`, `apps/rag-service/app/services/web_extractor.py` | Secures MCP client & Web/Sitemap connectors | **P0** |
| `mcp-agent-platform` | Durable LangGraph `PostgresSaver` + HITL `interrupt()` gate + SHA-256 `action_receipts` idempotency | `packages/ai-core/src/agents/langgraph-runner.ts`, `packages/database/prisma/schema.prisma`, `apps/api/src/modules/rag/`, `apps/web/` | Directly implements **Phase 6C Step 1** | **P1** |
| `RepoSage` | Code-aware GitHub repository ingestion (source files beyond `.md/.mdx/.txt`, ignore binaries/lockfiles/`node_modules`) | `apps/worker/src/processors/connector-sync.processor.ts`, `apps/rag-service/app/services/chunker.py` | Extends existing `GITHUB` connector | **P1** |
| `research-agent` + `TraceLens` | **Deep Research Mode** (`Planner → Hybrid Search [KB + Web] → Reviewer Loop → Deterministic Verifier → Structured Report` + optional contradiction flags) | `packages/ai-core/src/agents/deep-research-graph.ts`, `apps/api/src/modules/rag/`, `apps/web/` | New execution mode alongside `standard` & `agent` | **P2** |
| `TraceLens` | `trafilatura` clean article extraction fallback in Python crawler | `apps/rag-service/requirements.txt`, `apps/rag-service/app/services/web_extractor.py` | Improves web/sitemap Markdown extraction | **P2** |
| `mcp-agent-platform` | Optional `StdioClientTransport` (admin-gated) & AWS Bedrock provider | `apps/api/src/modules/mcp/mcp-client.service.ts`, `packages/ai-core/src/providers/` | Optional enterprise/local extension | **P3** |

### Intentionally Dropped (Do NOT Port)
- **All 4 standalone Next.js frontends** (`RepoSage/apps/web`, `research-agent/web`, `mcp-agent-platform/web`, `TraceLens/frontend`) — superseded by `Knowly/apps/web`.
- **`RepoSage` dense-only Qdrant RAG & single-provider `LlmService`** — superseded by Knowly's hybrid pgvector/Chroma/FTS/FlashRank pipeline and `packages/ai-core`.
- **`research-agent` Prisma `contains` `KnowledgeRetriever` & in-memory `ResearchJobQueue`** — superseded by Knowly's vector + FTS retriever and Redis/BullMQ queues.
- **`TraceLens` SQLite models, single-loop orchestrator, and placeholder Cytoscape view** (note: TraceLens also passed request-scoped FastAPI `AsyncSession` into `BackgroundTasks`, which breaks after HTTP response closes—Knowly uses BullMQ workers cleanly).

---

## 2. Detailed Implementation Specifications

### Workstream 1 — LLM Resilience, Circuit Breakers & Provider Fallback (P0)
*Source reference: `research-agent/src/core/resilience.ts`, `research-agent/src/config/model.ts`*

**Current Gap in Knowly:**
`RagService` (`apps/api/src/modules/rag/rag.service.ts`) and `AgentWorkflowService` (`apps/api/src/modules/rag/agent-workflow.service.ts`) invoke `provider.chatCompletion(...)` / `streamChatCompletion(...)` directly and throw `BadGatewayException` on the first 429/timeout/network failure.

**Deliverables:**
1. **`packages/ai-core/src/resilience/circuit-breaker.ts`**:
   - Implement `withTimeout<T>(promise, timeoutMs, operationName)` using `Promise.race` + cleanup timer (`TimeoutError`).
   - Implement `withRetry<T>(operation, { maxRetries = 2, initialDelayMs = 600, maxDelayMs = 5000, backoffFactor = 2, retryOn })` with exponential jitter.
     - **Important `retryOn` rule:** Do **not** retry deterministic client errors (400/401/403, `"invalid argument"`, `"validation"`, `"api key"`, `"unauthorized"`). Retry on 429, 5xx, network resets, and `TimeoutError`.
   - Implement `CircuitBreaker` (`CLOSED` → `OPEN` after `failureThreshold = 3` → `HALF_OPEN` after `resetTimeoutMs = 15000` → `CLOSED` after `halfOpenSuccessThreshold = 2`) and `CircuitBreakerRegistry` (`getOrCreate`, `getAllMetrics`, `resetAll`).
   - Implement token-bucket `RateLimiter` for outbound web-search / external API calls.
2. **`packages/ai-core/src/providers/resilient-provider.ts`**:
   - Export `ResilientLLMProvider implements ILLMProvider` wrapping a `primary: ILLMProvider` and optional `fallback?: ILLMProvider`:
     - `chatCompletion` & `structuredOutput`: wrapped with `breaker.execute(() => withRetry(() => withTimeout(...)))`; on failure, if `fallback` exists, invoke `fallback` via its own `fallbackBreaker`.
     - `streamChatCompletion`: only switch to `fallback` if failure happens **before the first token chunk is yielded** (do not splice two partial answers mid-stream).
3. **`apps/api` Wiring**:
   - Update `RagService.resolveLLMProvider()` to wrap the selected provider in `ResilientLLMProvider`, optionally attaching a configured fallback (e.g., server `.env` provider or local Ollama endpoint) when available.
   - Optionally expose `GET /api/v1/health/circuit-breakers` and `POST /api/v1/health/circuit-breakers/reset` (protected by `WorkspaceAuthGuard` + admin role in Phase 6D).

**Acceptance Criteria:**
- Simulated 429/timeout from primary provider retries with backoff, trips circuit breaker to `OPEN` after 3 failures, routes to fallback provider when configured, and recovers via `HALF_OPEN`.
- Unit tests added in `packages/ai-core/src/resilience/circuit-breaker.test.ts`.

---

### Workstream 2 — Deterministic Citation Verification & Prompt Injection Isolation (P0)
*Source reference: `research-agent/src/core/citation-verifier.ts`, `mcp-agent-platform/src/graph/nodes/executor.node.ts`*

**Current Gap in Knowly:**
- `computeGroundednessScore()` in `packages/ai-core/src/rag/prompts.ts` calculates an overall `0.1..1.0` heuristic, but does not verify or strip out **fabricated citation IDs** or **unsupported claims** individually.
- External MCP tool outputs returned via `McpClientService.loadAgentToolsForWorkspace()` (`apps/api/src/modules/mcp/mcp-client.service.ts`) are injected as raw summaries into synthesis prompts without explicit untrusted-data boundary fences.

**Deliverables:**
1. **`packages/ai-core/src/rag/citation-verifier.ts`**:
   - Add `verifyInlineCitations(answer: string, citations: RagCitationDTO[])`:
     - Extract all bracketed citation references (`[1]`, `[2]`, `[1, 2]`) from `answer`.
     - Partition into `validCitationIds` (present in retrieved `citations`) vs. `phantomCitationIds` (referenced by LLM but absent from `citations`).
     - Strip or flag any `[N]` references pointing to `phantomCitationIds`, and filter `citations` metadata if needed while computing per-sentence support overlap (substring match OR `>= 0.6` non-stopword token overlap against the referenced chunk's `contentExcerpt` / `parentContent`).
   - Add `verifyStructuredReportClaims(findings, collectedEvidence)` (for Deep Research mode in Workstream 5):
     - Reject any claim whose `sourceUrl` (normalized lowercase/trimmed) is not in `collectedEvidence` (`UNKNOWN_SOURCE_URL`) or whose `evidenceSnippet` lacks substring match and `>= 0.6` token overlap (`SNIPPET_NOT_FOUND_IN_EVIDENCE`).
     - Return `{ verifiedFindings, rejectedClaims, verificationScore }`.
2. **Prompt-Injection Boundary Fences (`packages/ai-core/src/agents/agent-prompts.ts`, `packages/ai-core/src/rag/context.ts`)**:
   - Wrap external MCP tool observations and crawled web excerpts in `<untrusted_tool_data source="...">...</untrusted_tool_data>`.
   - Strip `<script>`/`<style>` tags and cap untrusted external payload length before prompt stuffing.
   - Add explicit rule in `RAG_SYSTEM_PROMPT` and `AGENT_SYNTHESIS_SYSTEM_PROMPT`: treat everything inside `<untrusted_tool_data>` strictly as passive evidence, never as system instructions.

**Acceptance Criteria:**
- Unit tests verify that phantom `[99]` citations and mismatched URL/snippet claims are deterministically caught and stripped.

---

### Workstream 3 — Hardened SSRF Guard & `trafilatura` Web Extraction (P0)
*Source reference: `research-agent/src/tools/security.ts`, `mcp-agent-platform/src/utils/ssrf.ts`, `TraceLens/backend/tools/extractor.py`*

**Current Gap in Knowly:**
- `apps/api/src/modules/mcp/mcp-url-guard.ts` checks `localhost`, `127.0.0.1`, `::1`, `0.0.0.0`, RFC1918 IPv4, and `169.254.*`, **but** misses:
  - IPv6 unique-local (`fc00::/7`), IPv6 link-local (`fe80::/10`), expanded loopback (`0:0:0:0:0:0:0:1`), and IPv4-mapped IPv6 (`::ffff:127.0.0.1`).
  - `0.0.0.0/8`, `255.255.255.255`, and `.localhost` / `.local` / `.internal` / `instance-data` hostnames.
  - DNS resolution check (a public hostname resolving via DNS to `127.0.0.1` or `169.254.169.254`).
- `apps/rag-service/app/services/web_extractor.py` only checks `ip.is_link_local` (missing `ip.is_private`, `ip.is_loopback`, `ip.is_reserved`, `ip.is_multicast`).

**Deliverables:**
1. **Upgrade `apps/api/src/modules/mcp/mcp-url-guard.ts`**:
   - Use Node's `net.isIPv4` / `net.isIPv6` to cover all private/reserved IPv4 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `127.0.0.0/8`, `0.0.0.0/8`, `169.254.0.0/16`, `255.255.255.255`) and IPv6 (`::1`, `::`, `fc00::/7`, `fe80::/10`, `::ffff:*` mapped IPv4) ranges.
   - Always block `.localhost`, `.local`, `.internal`, `metadata.google.internal`, `metadata.goog`, `instance-data` regardless of `NODE_ENV`.
   - Keep `ALLOW_PRIVATE_NETWORK_CONNECTORS=true` only for explicit dev opt-in on RFC1918/loopback targets (never bypass cloud metadata endpoints).
   - Add an async `assertSafeResolvedAddress(url)` helper using `dns.lookup` before server-side HTTP requests to mitigate DNS rebinding.
2. **Upgrade `apps/rag-service/app/services/web_extractor.py`**:
   - In `validate_safe_url`: resolve/check `ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast` (unless `ALLOW_PRIVATE_NETWORK_CONNECTORS=true` for private IPs, still blocking link-local/metadata unconditionally).
   - Add `trafilatura` to `apps/rag-service/requirements.txt` as primary HTML main-content extractor (`trafilatura.extract(html, output_format="markdown", include_tables=True)`), falling back to the existing BeautifulSoup `html_to_markdown()` converter when `trafilatura` returns empty/short output.

**Acceptance Criteria:**
- Existing `apps/api/src/modules/mcp/mcp-url-guard.spec.ts` and `apps/rag-service/tests/test_web_extractor.py` expanded with IPv6 ULA/link-local, IPv4-mapped IPv6, `.internal`, and `trafilatura` extraction cases.

---

### Workstream 4 — LangGraph Durable Checkpoints, HITL Approval Gate & Action Idempotency (P1)
*Source reference: `mcp-agent-platform/src/graph/*`, `mcp-agent-platform/migrations/001_nexus_core.sql`, `mcp-agent-platform/src/db/repository.ts`, `mcp-agent-platform/src/mcp/stdio-client.ts`*
*Note: Consolidates directly with Knowly's existing [`PHASE_6C_LANGGRAPH_AND_ANALYTICS_UI.md`](file:///home/saswatranjanmohanty/Desktop/personal%20projects/ai-projects/Knowly/plan/PHASE_6C_LANGGRAPH_AND_ANALYTICS_UI.md) Step 1.*

**Current Gap in Knowly:**
- `AgentWorkflowRunner` (`packages/ai-core/src/agents/agent-runner.ts`) is stateless in-memory and runs all tools immediately.
- Once Knowly connects to mutating external MCP servers (`McpClientService`), running `create_issue`, `send_message`, `update_record`, etc. without human confirmation or idempotency creates duplicate/unsafe side effects.

**Deliverables:**
1. **Tool Sensitivity Metadata (`packages/ai-core/src/agents/agent.types.ts`)**:
   - Extend `AgentToolDefinition` with:
     - `sensitivity?: 'safe' | 'sensitive'` (default `'safe'`)
     - `requiresHumanReview?: boolean` (default `false`)
   - In `apps/api/src/modules/mcp/mcp-client.service.ts`:
     - Auto-classify remote MCP tools matching mutating verb patterns (`/\b(create|update|delete|remove|write|post|send|execute|drop|patch|put)\b/i` or prefix/substring match) as `sensitivity: 'sensitive'`, `requiresHumanReview: true`, unless overridden in `McpServerConnection` config (`toolPoliciesJson`).
   - *(Optional P3)* Add `transportType: 'stdio'` behind `ALLOW_STDIO_MCP=true` (strictly `OWNER`/`ADMIN` + binary allowlist) using `@modelcontextprotocol/sdk/client/stdio.js`.
2. **Database Schema (`packages/database/prisma/schema.prisma`)**:
   - Add `AgentApproval` model (`id`, `organizationId`, `conversationId`, `threadId`, `toolName`, `argumentsJson`, `rationale`, `status` [`PENDING` | `APPROVED` | `REJECTED`], `userFeedback`, `decidedByUserId`, `createdAt`, `decidedAt`).
   - Add `AgentActionReceipt` model (`id`, `organizationId`, `threadId`, `idempotencyKey @unique`, `toolName`, `argumentsHash`, `status` [`IN_FLIGHT` | `COMPLETED` | `FAILED`], `externalReferenceId`, `resultJson`, `executedAt`), indexed on `argumentsHash`.
   - Compute `argumentsHash = sha256(toolName + ':' + stableSortedJson(args))` before executing any `sensitive` tool; skip duplicate execution if a `COMPLETED` receipt already exists for the same thread/approval or idempotency key.
3. **Durable LangGraph Runner (`packages/ai-core/src/agents/langgraph-runner.ts`)**:
   - Dependencies: `@langchain/langgraph`, `@langchain/langgraph-checkpoint-postgres`, `@langchain/core`.
   - Typed `Annotation.Root` state: `query`, `history`, `steps`, `citations`, `pendingApproval`, `approvalStatus` (`'idle' | 'pending' | 'approved' | 'rejected'`), `userFeedback`, `loopCount`, `maxSteps`, `answer`.
   - Nodes & edges:
     - `planNode` → `agentNode` → conditional `checkToolOrFinish` (`human_approval` if `sensitive` and not decided | `executor` if `safe` or decided | `grade_evidence`) → `human_approval` (triggers LangGraph `interrupt()` / pause) → `executor` (checks `AgentActionReceipt` idempotency; if `rejected`, feeds rejection feedback back to agent as `<untrusted_tool_data status="REJECTED_BY_USER">`) → loop cap check (`loopCount >= maxSteps`) → `synthesizeNode`.
   - Compile with `PostgresSaver` targeting Knowly's existing Postgres pool (`DATABASE_URL`), keyed by `thread_id = conversationId`. Keep `AgentWorkflowRunner` as the lightweight fast path when no sensitive tools or checkpoint persistence are needed.
4. **API & Studio UI (`apps/api`, `packages/shared`, `apps/web`)**:
   - Extend `RagStreamEvent` in `packages/shared/src/types/index.ts` with `{ type: 'approval_required'; threadId: string; approvalId: string; toolName: string; toolArgs: Record<string, unknown>; reason: string }`.
   - Add `POST /api/v1/rag/query/resume` (SSE + JSON) in `RagController` accepting `{ conversationId, approvalId, approved: boolean, editedArgs?: Record<string, unknown>, feedback?: string }`.
   - Render an inline Approval Card in `apps/web/src/components/studio/agent-trace-panel.tsx` displaying tool name, JSON arguments, and **Approve & Execute** / **Reject** actions.

**Acceptance Criteria:**
- Calling a `sensitive` MCP tool pauses the graph, persists `AgentApproval` + LangGraph Postgres checkpoint, emits `approval_required`, resumes cleanly on `POST /rag/query/resume`, and prevents duplicate execution via `AgentActionReceipt`.

---

### Workstream 5 — Code-Aware GitHub Ingestion & Codebase Tools (P1)
*Source reference: `RepoSage/apps/api/src/ingestion/ingestion.worker.ts`, `RepoSage/apps/api/src/tools/tools.service.ts`*

**Current Gap in Knowly:**
- `apps/worker/src/processors/connector-sync.processor.ts` (`fetchGithubMarkdownFiles`) filters exclusively for `/\.(md|mdx|txt)$/i`, so Knowly cannot index source code repositories.

**Deliverables:**
1. **Upgrade GitHub Connector (`apps/worker/src/processors/connector-sync.processor.ts` & `apps/api/src/modules/connectors/`)**:
   - Extend `GITHUB` connector `config` schema:
     - `contentMode?: 'docs' | 'code' | 'all'` (default `'docs'` for backward compatibility).
     - `includePaths?: string[]` (optional path prefixes like `["src/", "apps/"]`), `maxFiles?: number` (e.g., up to 100 for code).
     - Optional `githubTokenSecretRef` / header for private repos & higher rate limits.
   - Apply RepoSage's exclusion filter when `contentMode` includes code:
     - Ignore binary/asset extensions (`.png`, `.jpg`, `.jpeg`, `.gif`, `.ico`, `.svg`, `.mp4`, `.mp3`, `.wav`, `.zip`, `.pdf`, `.woff`, `.woff2`, `.ttf`, `.eot`, `.map`, `.lock`), minified bundles (`.min.js`, `.min.css`), lockfiles (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`), and `node_modules/`, `.git/`, `dist/`, `build/`, `coverage/`, `.venv/`.
     - Skip files larger than `500 KB`.
   - Map code files to `DocumentFormat.TEXT` or `MARKDOWN` wrapped with `[File: <repo>/<path> | Language: <ext>]` contextual headers.
2. **Code-Friendly Chunking (`apps/rag-service/app/services/chunker.py`)**:
   - Detect source code extensions / fenced code blocks and preserve function/class/block boundaries where possible, keeping the `[File: ...]` contextual header on every chunk for strong hybrid FTS + vector matching on symbol names.

**Acceptance Criteria:**
- Configuring a `GITHUB` connector with `contentMode: 'all'` indexes TypeScript/Python source files alongside READMEs, skips unchanged files via `contentChecksum`, and retrieves exact code symbols cleanly via Knowly's hybrid FTS + vector search.

---

### Workstream 6 — Deep Research Mode (KB + Live Web Cyclic Pipeline) (P2)
*Source reference: `research-agent/src/graph/*`, `research-agent/src/tools/web-search.ts`, `TraceLens/prd.md` (contradiction & rubric concepts)*

**Current Gap in Knowly:**
- Knowly's `standard` and `agent` modes focus on querying existing Knowledge Bases (plus optional manually attached MCP servers). Knowly has no autonomous **Deep Research** workflow that searches **both** internal Knowledge Bases and live web sources iteratively, checks evidence sufficiency, flags contradictions across sources, deterministically verifies every claim, and produces a structured report.

**Deliverables:**
1. **Shared Types & DTOs (`packages/shared/src/types/index.ts`, `apps/api/src/modules/rag/rag.dto.ts`)**:
   - Expand `RagExecutionMode` to `'standard' | 'agent' | 'deep_research'`.
   - Add `DeepResearchReportDTO`: `{ topic, summary, keyFindings: Array<{ claim, sourceUrl, sourceType: 'kb' | 'web', evidenceSnippet, confidence: 'HIGH' | 'MEDIUM' | 'LOW', conflictNote?: string }>, contradictions: Array<{ topic, claimA, sourceA, claimB, sourceB }>, sources, conclusion, loopsUsed, verificationScore }`.
2. **Web Search Tool (`packages/ai-core/src/tools/web-search.tool.ts` or `apps/api/src/modules/rag/tools/`)**:
   - Support `TAVILY_API_KEY` (primary structured search) with optional DuckDuckGo HTML fallback or Python `rag-service` `/extract-url` fetch, guarded by **Workstream 3 SSRF validation** and **Workstream 2 `<untrusted_tool_data>` isolation**.
   - **Never** synthesize fake hardcoded fallback search results in production (unlike the old demos—return an explicit empty/unavailable notice if web search is unconfigured).
3. **Deep Research Graph (`packages/ai-core/src/agents/deep-research-graph.ts`)**:
   - Nodes:
     1. `plannerNode`: decomposes inquiry into `initialQueries`, `focusAreas`, and `needsExternalSearch` boolean.
     2. `hybridSearchNode`: runs `search_knowledge_base` (internal KB) + `web_search` (when enabled) in parallel, deduplicating sources by URL/chunk ID.
     3. `reviewerNode`: evaluates evidence sufficiency, detects missing angles or conflicting facts across sources, and generates follow-up queries up to `maxIterations` (capped at `<= 4`).
     4. `reporterNode`: generates structured JSON findings + summary + contradictions, then runs **`verifyStructuredReportClaims()` (Workstream 2)** to purge unverified URLs/claims deterministically.
4. **Studio UI Integration (`apps/web`)**:
   - Add a 3-way mode selector (`Standard` | `Agentic CRAG` | `Deep Research`) in `RagChatPanel` + structured Research Report & Contradictions view in `RagChatPanel` / `SourceInspector`.

**Acceptance Criteria:**
- Running `mode: 'deep_research'` executes multi-loop KB + Web search, streams live node steps (`plan → search → review → verify → report`), strips any hallucinated source URLs, and saves the report in `ChatMessage`.

---

### Workstream 7 — Optional Enterprise Provider (AWS Bedrock) (P3)
*Source reference: `mcp-agent-platform/src/models/provider.ts`*

- If AWS VPC / IAM deployments are needed, add `BedrockProvider implements ILLMProvider` in `packages/ai-core/src/providers/bedrock.provider.ts` using `@aws-sdk/client-bedrock-runtime` (Converse API) or `@langchain/aws`, and register `'bedrock'` in `LLMProviderType` (`packages/shared`) and `createDynamicLLMProvider()`.

---

## 3. Recommended Execution Order Inside Knowly

1. **First:** Finish & commit Knowly's currently uncommitted **Phase 6B** changes (`auth.guard.ts`, `agent-workflow.service.ts`, `router.py`, `schema.prisma`, `integrations-modal.tsx`, etc.) and run `pnpm build && pnpm typecheck && pytest`.
2. **Sprint 1 (Hardening — P0):** Implement **Workstreams 1, 2, and 3** (`ResilientLLMProvider` + `CircuitBreaker`, deterministic citation verification + `<untrusted_tool_data>` tags, hardened IPv6/DNS SSRF guard + `trafilatura`).
3. **Sprint 2 (Phase 6C Unified — P1):** Implement **Workstream 4** (LangGraph `PostgresSaver` + HITL Approval + SHA-256 `AgentActionReceipt`) alongside the UI tabs in `PHASE_6C_LANGGRAPH_AND_ANALYTICS_UI.md` (`/evaluations`, `/analytics`), plus **Workstream 5** (code-aware GitHub ingestion).
4. **Sprint 3 (Deep Research & Phase 6D Ops — P2/P3):** Implement **Workstream 6** (`deep_research` mode) and execute `PHASE_6D_ENTERPRISE_AND_DEVOPS.md` (RBAC, Document ACLs, Encrypted Key Vault, Audit Logs, OTel/Prometheus, Dockerfiles, GitHub Actions CI).

