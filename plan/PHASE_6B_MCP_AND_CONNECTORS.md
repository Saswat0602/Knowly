# Phase 6B Implementation Plan: MCP Ecosystem, Workspace API Keys & Data Connectors

> **Goal:** Turn Knowly from an internal web UI into a two-way Model Context Protocol (MCP) platform with scoped Workspace API Keys and automated Web/GitHub ingestion connectors.

**Prerequisites:** Phase 6A (complete).

---

## 1. Architecture Overview

```mermaid
flowchart LR
    ExtAgent["Cursor / Claude Desktop / Antigravity"] -->|"Bearer kn_live_... (MCP Streamable HTTP)"| MCPServer["Knowly MCP Server (/api/v1/mcp)"]
    MCPServer --> AuthGuard["WorkspaceAuthGuard (JWT + API Key)"]
    MCPServer --> RagSvc["RagService / AgentWorkflowService / DocumentService"]

    Agent["Knowly AgentWorkflowService"] --> MCPClient["McpClientService"]
    MCPClient -->|"Dynamic MCP Tools"| ExtTools["External MCP Servers (GitHub, Notion, Jira, Postgres)"]

    Cron["BullMQ Repeatable Sync"] --> Worker["apps/worker Connector Sync"]
    Worker -->|"SHA-256 contentChecksum diff"| PyRag["apps/rag-service (/crawl-url, /process-document)"]
```

---

## 2. Sub-Phase Breakdown & Exact Deliverables

### Step 1 — Scoped Workspace API Keys (`packages/database`, `apps/api`)
External MCP clients (Cursor, Claude Desktop, CI scripts) need non-expiring/scoped auth tokens instead of short-lived user JWTs.

1. **Prisma Schema (`packages/database/prisma/schema.prisma`)**:
   - Add `ApiKey` model:
     - `id String @id @default(uuid())`
     - `organizationId String @map("organization_id")`
     - `name String`
     - `keyPrefix String @map("key_prefix")` (first 12 chars e.g. `kn_live_ab12`)
     - `keyHash String @unique @map("key_hash")` (SHA-256 of raw secret)
     - `scopes String[]` (`["rag:read", "rag:write", "mcp:read", "docs:write"]`)
     - `lastUsedAt DateTime? @map("last_used_at")`
     - `expiresAt DateTime? @map("expires_at")`
     - `revokedAt DateTime? @map("revoked_at")`
   - Run tracked migration: `pnpm --filter @knowly/database db:migrate -- --name add_api_keys_mcp_connectors`.
2. **Auth Module (`apps/api/src/modules/auth/`)**:
   - New `api-key.service.ts` + `api-key.controller.ts` (`POST /auth/api-keys`, `GET /auth/api-keys`, `DELETE /auth/api-keys/:id`).
   - Update `WorkspaceAuthGuard` (`auth.guard.ts`) to inspect `Bearer kn_live_...` tokens via SHA-256 lookup, enforce `revokedAt === null` and `expiresAt`, attach `scopes` to `WorkspaceContext`, and update `lastUsedAt` asynchronously.

---

### Step 2 — Knowly as an MCP Server (`apps/api/src/modules/mcp/`)
Allow external AI IDEs and agents to query Knowly Knowledge Bases securely.

1. **Dependencies**: `pnpm --filter=api add @modelcontextprotocol/sdk`
2. **Files**:
   - `apps/api/src/modules/mcp/mcp.module.ts`
   - `apps/api/src/modules/mcp/mcp-server.controller.ts` — Mounts Streamable HTTP / SSE transport at `/api/v1/mcp` protected by `WorkspaceAuthGuard`.
   - `apps/api/src/modules/mcp/mcp-server.service.ts` — Registers workspace-scoped MCP tools & resources:
     - `list_knowledge_bases()`: lists KBs belonging to `workspace.organizationId`
     - `list_documents(knowledgeBaseId)`: lists indexed documents & chunk counts
     - `search_knowledge_base(knowledgeBaseId, query, topK)`: executes `RagService.retrieveChunks`
     - `read_document_chunks(documentId, limit)`: returns sequential chunks
     - `ask_knowly(knowledgeBaseId, query, mode)`: runs `RagService.query` or `AgentWorkflowService.executeQuery` and returns grounded answer + citations
3. **Studio UX**:
   - Add an **"MCP Integration"** modal/tab in Studio Header generating ready-to-paste `mcpServers` JSON snippets for Claude Desktop, Cursor, and Antigravity.

---

### Step 3 — Knowly as an MCP Client (`apps/api/src/modules/mcp/`, `apps/web`)
Let Knowly's Agentic mode discover and invoke external tools alongside internal Knowledge Base tools.

1. **Prisma Schema**:
   - Add `McpServerConnection` model (`id`, `organizationId`, `name`, `transportType` (`streamable_http` | `sse`), `url`, `encryptedHeadersJson`, `enabled`, `lastSyncedTools Json?`).
2. **Backend**:
   - `mcp-client.service.ts` — Connects to enabled workspace MCP servers (with strict SSRF URL guard blocking private/loopback metadata IPs in production unless `ALLOW_LOCAL_MCP=true`), caches tool schemas per workspace, and converts JSON Schema parameters to Zod validators for `AgentWorkflowRunner`.
   - Wire into `AgentWorkflowService.buildTools()` so external MCP tools appear alongside `search_knowledge_base`, `list_knowledge_documents`, `read_document_chunks`, and `calculate_expression`.
3. **Frontend**:
   - Add MCP Connections manager inside Studio Settings (add/test/toggle MCP server URLs and preview discovered tools).

---

### Step 4 — Automated Data Connectors & Incremental Checksums (`apps/rag-service`, `apps/worker`, `apps/api`)
Eliminate manual-only file uploads by supporting Web URLs, Sitemaps, and GitHub Repositories.

1. **Prisma Schema**:
   - Add `contentChecksum String? @map("content_checksum")` and `sourceUrl String? @map("source_url")` + `connectorId String? @map("connector_id")` to `Document`.
   - Add `DataConnector` model (`id`, `knowledgeBaseId`, `organizationId`, `type` (`WEB_URL` | `SITEMAP` | `GITHUB`), `config Json`, `syncCron String?`, `lastSyncAt DateTime?`, `status`).
2. **Python Crawler (`apps/rag-service`)**:
   - Install `httpx` + `beautifulsoup4` (or `trafilatura`) in `.venv` and add `POST /api/v1/extract-url` to fetch clean Markdown from web URLs or sitemap pages (with max page cap & SSRF validation).
3. **Connectors Module & Worker (`apps/api`, `apps/worker`)**:
   - `apps/api/src/modules/connectors/` (`connectors.controller.ts`, `connectors.service.ts`) for creating connectors, triggering manual sync (`POST /connectors/:id/sync`), and scheduling BullMQ repeatable jobs.
   - `apps/worker/src/processors/connector-sync.processor.ts` — Computes SHA-256 `contentChecksum` before calling `/process-document` and skips unchanged documents so existing vectors are preserved without wasted embedding calls.

---

## 3. Verification Plan

1. **Unit Tests**:
   - `api-key.service.spec.ts`: key generation, SHA-256 validation, expiry/revocation rejection.
   - `mcp-server.service.spec.ts`: org isolation on MCP tools (`list_knowledge_bases`, `search_knowledge_base`).
   - `mcp-client.service.spec.ts`: dynamic MCP tool wrapping + SSRF guard.
   - Python `pytest`: URL HTML-to-Markdown extraction tests.
2. **Live E2E**:
   - Create an API key via `POST /api/v1/auth/api-keys`, authenticate an MCP Inspector/client against `POST /api/v1/mcp`, list tools, and execute `search_knowledge_base`.
   - Sync a sample URL/Markdown page via `POST /api/v1/connectors` and verify re-syncing skips re-indexing via `contentChecksum`.
3. **Build & Lint**: `pnpm build && pnpm typecheck && pnpm lint && pnpm --filter=api test && .venv/bin/pytest -v`.

