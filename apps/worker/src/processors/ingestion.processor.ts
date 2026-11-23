import { Worker, Job } from 'bullmq';
import { QueueName, DocumentIngestionJobData, DocumentStatus } from '@knowly/shared';
import { prisma } from '@knowly/database';
import { RecursiveCharacterChunker } from '@knowly/rag';

export function createDocumentIngestionWorker(redisConnection: { host: string; port: number; password?: string }) {
  const chunker = new RecursiveCharacterChunker({ chunkSize: 800, chunkOverlap: 80 });

  const worker = new Worker<DocumentIngestionJobData>(
    QueueName.DOCUMENT_INGESTION,
    async (job: Job<DocumentIngestionJobData>) => {
      const { documentId, originalFilename } = job.data;
      console.log(`[Worker] Starting ingestion job ${job.id} for document: ${documentId} (${originalFilename})`);

      try {
        // Step 1: Update document status to EXTRACTING
        await prisma.document.update({
          where: { id: documentId },
          data: { status: DocumentStatus.EXTRACTING },
        });

        // Step 2: Extraction simulation (will be implemented in Milestone 2)
        const sampleText = `Extracted text content from ${originalFilename}. This document contains foundational information for knowledge retrieval in the Knowly platform.`;

        // Step 3: Chunking
        await prisma.document.update({
          where: { id: documentId },
          data: { status: DocumentStatus.CHUNKING },
        });

        const rawChunks = await chunker.splitText(sampleText, { pageNumber: 1 });
        console.log(`[Worker] Created ${rawChunks.length} chunks for document: ${documentId}`);

        // Step 4: Save chunks
        for (const chunk of rawChunks) {
          await prisma.documentChunk.create({
            data: {
              documentId,
              chunkIndex: chunk.chunkIndex,
              content: chunk.content,
              tokenCount: chunk.tokenCount,
              pageNumber: chunk.metadata.pageNumber ?? 1,
              metadata: chunk.metadata as object,
            },
          });
        }

        // Step 5: Mark as ready for embedding or indexed
        await prisma.document.update({
          where: { id: documentId },
          data: { status: DocumentStatus.INDEXED },
        });

        console.log(`[Worker] Successfully finished document ingestion for: ${documentId}`);
        return { success: true, chunkCount: rawChunks.length };
      } catch (error) {
        console.error(`[Worker] Failed processing document ${documentId}:`, error);
        await prisma.document.update({
          where: { id: documentId },
          data: {
            status: DocumentStatus.FAILED,
            errorMessage: error instanceof Error ? error.message : 'Unknown ingestion error',
          },
        });
        throw error;
      }
    },
    {
      connection: redisConnection,
      concurrency: parseInt(process.env.WORKER_CONCURRENCY || '5', 10),
    },
  );

  worker.on('completed', (job) => {
    console.log(`[Worker] Job ${job.id} completed successfully`);
  });

  worker.on('failed', (job, err) => {
    console.error(`[Worker] Job ${job?.id} failed with error:`, err);
  });

  return worker;
}

