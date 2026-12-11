import * as fs from 'fs/promises';
import * as path from 'path';
import { Worker, Job } from 'bullmq';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { QueueName, DocumentIngestionJobData, DocumentStatus } from '@knowly/shared';
import { prisma } from '@knowly/database';
import {
  createWorkerRedisClient,
  indexDocumentBytes,
  resolvePythonServiceBaseUrl,
} from './document-indexer.helper';

async function loadDocumentBytes(fileKey: string, baseUploadDir: string): Promise<Buffer> {
  if (process.env.STORAGE_DRIVER === 's3') {
    const endpoint = process.env.STORAGE_ENDPOINT || 'localhost';
    const port = process.env.STORAGE_PORT || '9000';
    const protocol = process.env.STORAGE_USE_SSL === 'true' ? 'https' : 'http';
    const bucket = process.env.STORAGE_BUCKET || 'knowly-documents';
    const client = new S3Client({
      endpoint: `${protocol}://${endpoint}:${port}`,
      region: process.env.STORAGE_REGION || 'us-east-1',
      credentials: {
        accessKeyId: process.env.STORAGE_ACCESS_KEY || 'minioadmin',
        secretAccessKey: process.env.STORAGE_SECRET_KEY || 'minioadmin',
      },
      forcePathStyle: true,
    });
    const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: fileKey }));
    if (!res.Body) throw new Error(`Empty S3 body for ${fileKey}`);
    return Buffer.from(await res.Body.transformToByteArray());
  }

  const filePath = path.join(baseUploadDir, fileKey);
  console.log(`[Worker] Reading file from disk: ${filePath}`);
  return fs.readFile(filePath);
}

/**
 * BullMQ worker orchestrating asynchronous document ingestion.
 */
export function createDocumentIngestionWorker(redisConnection: {
  host: string;
  port: number;
  password?: string;
}) {
  const pythonServiceBaseUrl = resolvePythonServiceBaseUrl();
  const baseUploadDir =
    process.env.STORAGE_LOCAL_DIR || path.resolve(process.cwd(), '../../data/uploads');
  const cacheRedis = createWorkerRedisClient(redisConnection);

  const worker = new Worker<DocumentIngestionJobData>(
    QueueName.DOCUMENT_INGESTION,
    async (job: Job<DocumentIngestionJobData>) => {
      const { documentId, knowledgeBaseId, fileKey, format, originalFilename } = job.data;
      console.log(`\n======================================================`);
      console.log(`[Worker] Picked up Ingestion Job ${job.id}`);
      console.log(`Document: ${originalFilename} [ID: ${documentId}] (Format: ${format})`);
      console.log(`======================================================`);

      try {
        await prisma.document.update({
          where: { id: documentId },
          data: { status: DocumentStatus.EXTRACTING, errorMessage: null },
        });

        const fileBytes = await loadDocumentBytes(fileKey, baseUploadDir);
        const { chunkCount, totalTokens } = await indexDocumentBytes({
          documentId,
          knowledgeBaseId,
          filename: originalFilename,
          format,
          fileBytes,
          pythonServiceBaseUrl,
          cacheRedis,
        });

        console.log(`[Worker] Ingestion COMPLETE for "${originalFilename}" [${documentId}]`);
        console.log(`Chunks Saved: ${chunkCount} | Total Tokens: ~${totalTokens}\n`);

        return {
          success: true,
          chunkCount,
          totalTokens,
          indexedInChroma: true,
        };
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : 'Unknown ingestion error';
        console.error(`[Worker] Failed processing document ${documentId}:`, error);

        await prisma.document.update({
          where: { id: documentId },
          data: {
            status: DocumentStatus.FAILED,
            errorMessage: errorMsg,
          },
        });

        throw error;
      }
    },
    {
      connection: redisConnection,
      concurrency: 2,
    },
  );

  worker.on('failed', (job, err) => {
    console.error(`[Worker] Job ${job?.id} FAILED: ${err.message}`);
  });

  return worker;
}
