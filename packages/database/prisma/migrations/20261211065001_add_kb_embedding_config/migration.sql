-- AlterTable
ALTER TABLE "knowledge_bases" ADD COLUMN     "embedding_dimensions" INTEGER NOT NULL DEFAULT 384,
ADD COLUMN     "embedding_model" TEXT NOT NULL DEFAULT 'all-MiniLM-L6-v2',
ADD COLUMN     "embedding_provider" TEXT NOT NULL DEFAULT 'local';

