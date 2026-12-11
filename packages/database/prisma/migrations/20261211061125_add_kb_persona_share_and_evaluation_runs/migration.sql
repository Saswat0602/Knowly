-- AlterTable
ALTER TABLE "knowledge_bases" ADD COLUMN     "default_temperature" DOUBLE PRECISION DEFAULT 0.2,
ADD COLUMN     "public_share_token" TEXT,
ADD COLUMN     "system_prompt" TEXT;

-- CreateTable
CREATE TABLE "evaluation_runs" (
    "id" TEXT NOT NULL,
    "knowledge_base_id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Evaluation Run',
    "execution_mode" TEXT NOT NULL DEFAULT 'standard',
    "model_used" TEXT,
    "total_cases" INTEGER NOT NULL,
    "passed" INTEGER NOT NULL,
    "failed" INTEGER NOT NULL,
    "avg_context_recall" DOUBLE PRECISION NOT NULL,
    "avg_citation_accuracy" DOUBLE PRECISION NOT NULL,
    "avg_groundedness_score" DOUBLE PRECISION NOT NULL,
    "avg_latency_ms" DOUBLE PRECISION NOT NULL,
    "results_json" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evaluation_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "evaluation_runs_organization_id_created_at_idx" ON "evaluation_runs"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "evaluation_runs_knowledge_base_id_created_at_idx" ON "evaluation_runs"("knowledge_base_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "knowledge_bases_public_share_token_key" ON "knowledge_bases"("public_share_token");

-- AddForeignKey
ALTER TABLE "evaluation_runs" ADD CONSTRAINT "evaluation_runs_knowledge_base_id_fkey" FOREIGN KEY ("knowledge_base_id") REFERENCES "knowledge_bases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_runs" ADD CONSTRAINT "evaluation_runs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

