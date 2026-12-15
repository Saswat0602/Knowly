-- CreateTable
CREATE TABLE "agent_approvals" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "conversation_id" TEXT,
    "thread_id" TEXT NOT NULL,
    "step_id" TEXT NOT NULL,
    "tool_name" TEXT NOT NULL,
    "arguments_json" JSONB NOT NULL,
    "arguments_hash" TEXT NOT NULL,
    "rationale" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "user_feedback" TEXT,
    "decided_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMP(3),

    CONSTRAINT "agent_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_action_receipts" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "thread_id" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "tool_name" TEXT NOT NULL,
    "arguments_hash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IN_FLIGHT',
    "result_summary" TEXT,
    "result_json" JSONB,
    "executed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_action_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agent_approvals_organization_id_thread_id_status_idx" ON "agent_approvals"("organization_id", "thread_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "agent_action_receipts_idempotency_key_key" ON "agent_action_receipts"("idempotency_key");

-- CreateIndex
CREATE INDEX "agent_action_receipts_organization_id_arguments_hash_idx" ON "agent_action_receipts"("organization_id", "arguments_hash");

-- CreateIndex
CREATE INDEX "agent_action_receipts_thread_id_idx" ON "agent_action_receipts"("thread_id");

-- AddForeignKey
ALTER TABLE "agent_approvals" ADD CONSTRAINT "agent_approvals_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_action_receipts" ADD CONSTRAINT "agent_action_receipts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
