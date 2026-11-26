-- AlterTable
ALTER TABLE "chat_messages" ADD COLUMN     "agent_steps" JSONB,
ADD COLUMN     "execution_mode" TEXT DEFAULT 'standard';
