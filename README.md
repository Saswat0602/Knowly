# Knowly — Enterprise AI Knowledge & Autonomous RAG Platform

Knowly is a production-grade, multi-tenant AI Knowledge Platform architected as a high-performance **Turborepo monorepo with pnpm**. It decouples asynchronous document ingestion from low-latency question answering, supporting hybrid search, pgvector indexing, reranking, and autonomous AI agent workflows.

---

## 🏗️ Architecture & Monorepo Topology

```
Knowly/
│
├── apps/
│   ├── web/                  # Next.js 15 App Router frontend (Studio UI, KB Manager, Chat)
│   ├── api/                  # NestJS backend (Auth, Knowledge Bases, Hybrid RAG API, BullMQ)
│   ├── worker/               # Background BullMQ worker (Storage -> Python RAG -> pgvector)
│   └── rag-service/          # Python FastAPI service (PDF/DOCX/OCR, chunking, embeddings, ChromaDB, FlashRank)
│
├── packages/
│   ├── database/             # Prisma schema, migrations, PostgreSQL + pgvector client
│   ├── shared/               # Shared DTO contracts, enums, types, and Zod schemas
│   ├── ai-core/              # LLM providers, prompts, groundedness guard, RRF fusion & citations
│   ├── config/               # Base TypeScript configurations, environment schema validator
│   └── ui/                   # Reusable UI component library (Tailwind CSS)
│
├── docker-compose.yml        # PostgreSQL (pgvector/pgvector:pg16), Redis 7, MinIO S3
├── turbo.json                # Turborepo v2 pipeline orchestration
├── pnpm-workspace.yaml       # pnpm workspace definition
└── package.json              # Root scripts and dev dependencies
```

---

## ⚡ Tech Stack

| Layer | Technology |
|---|---|
| **Monorepo Engine** | Turborepo + pnpm |
| **Frontend** | Next.js 15 (App Router, React 19, Tailwind CSS) |
| **Main Backend** | NestJS (Modular Architecture, Swagger OpenAPI, Validation) |
| **Worker Engine** | Node.js + BullMQ + Redis |
| **Database** | PostgreSQL 16 + pgvector |
| **Object Storage** | MinIO (S3-compatible) |
| **AI Abstractions** | OpenAI API / LangChain-ready abstractions in `@knowly/ai-core` |
| **Validation** | Zod + Class Validator |
| **Deployment** | Docker Compose |

---

## 🔄 Two Decoupled RAG Pipelines

### 1. Document Ingestion Pipeline
```
[File Upload] → [Next.js Web] → [NestJS API] → [MinIO S3 Storage]
                                      │
                                      ▼
                             [BullMQ Queue (Redis)]
                                      │
                                      ▼
                       [Background Ingestion Worker]
                                      │
               ┌──────────────────────┼──────────────────────┐
               ▼                      ▼                      ▼
        [Text Extraction]     [Clean & Chunk]     [Embedding Generation]
                                                             │
                                                             ▼
                                                    [PostgreSQL + pgvector]
```

### 2. Question-Answering (RAG) Pipeline
```
[User Query] → [Query Processing] → [Hybrid Retrieval (Vector + Keyword)]
                                                │
                                                ▼
                                    [Cross-Encoder Reranking]
                                                │
                                                ▼
                                      [Context Construction]
                                                │
                                                ▼
                                    [LLM Streaming Generation]
                                                │
                                                ▼
                                   [Answer + Source Citations]
```

---

## 🚀 Getting Started (Milestone 1)

### 1. Prerequisites
- **Node.js**: `>= 20.0.0`
- **pnpm**: `>= 9.0.0` (`corepack enable pnpm`)
- **Docker & Docker Compose**: installed and running

### 2. Environment Setup
```bash
cp .env.example .env
```

### 3. Install Dependencies
```bash
pnpm install
```

### 4. Start Infrastructure Containers
```bash
pnpm docker:up
```
This launches:
- **PostgreSQL with pgvector** on `localhost:5432`
- **Redis** on `localhost:6379`
- **MinIO S3** on `localhost:9000` (Console on `http://localhost:9001`)

### 5. Generate Prisma Client
```bash
pnpm db:generate
# Push schema to database
pnpm db:push
```

### 6. Run the Platform in Development
```bash
pnpm dev
```
- **Web App**: [http://localhost:3000](http://localhost:3000)
- **NestJS API**: [http://localhost:4000/api/v1](http://localhost:4000/api/v1)
- **Swagger Docs**: [http://localhost:4000/docs](http://localhost:4000/docs)
- **Worker**: Runs BullMQ processor listening to Redis jobs

---

## 📋 Platform Roadmap & Modules

- **Module 1**: Knowledge Base Management (Foundation, multi-tenant orgs, upload)
- **Module 2**: Advanced RAG Engine (Intelligent chunking, pgvector, hybrid search)
- **Module 3**: Retrieval Intelligence (Query rewriting, relevance scoring, hallucinations reduction)
- **Module 4**: AI Workflows and Agents (Tool calling, LangGraph state machine)
- **Module 5**: Production Engineering (Evaluation, cost tracking, rate limiting, tracing)

