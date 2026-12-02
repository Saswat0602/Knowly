-- AlterTable
ALTER TABLE "chat_messages" ADD COLUMN     "completion_tokens" INTEGER,
ADD COLUMN     "estimated_cost_usd" DOUBLE PRECISION,
ADD COLUMN     "prompt_tokens" INTEGER,
ADD COLUMN     "query_rewrite_ms" INTEGER,
ADD COLUMN     "rerank_ms" INTEGER,
ADD COLUMN     "retrieval_ms" INTEGER,
ADD COLUMN     "total_tokens" INTEGER;
