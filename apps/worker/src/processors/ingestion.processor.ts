import * as fs from 'fs/promises';
import * as path from 'path';
import { Worker, Job } from 'bullmq';
import Redis from 'ioredis';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import {
  QueueName,
  DocumentIngestionJobData,
  DocumentStatus,
} from '@knowly/shared';
import { prisma } from '@knowly/database';

interface ProcessedChunk {
  chunkIndex: number;
  content: string;
  tokenCount: number;
  pageNumber?: number;
  metadata: Record<string, unknown>;
  embedding?: number[];
}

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
 * Extraction (PDF/DOCX/OCR), chunking, embedding, and ChromaDB indexing
 * are delegated exclusively to the Python RAG microservice to avoid duplicate logic.
 */
export function createDocumentIngestionWorker(redisConnection: {
  host: string;
  port: number;
  password?: string;
}) {
  const rawRagUrl = (process.env.RAG_SERVICE_URL || 'http://localhost:8001')
    .trim()
    .replace(/\/+$/, '');
  const pythonServiceBaseUrl = rawRagUrl.endsWith('/api/v1')
    ? rawRagUrl.slice(0, -'/api/v1'.length)
    : rawRagUrl;
  const baseUploadDir =
    process.env.STORAGE_LOCAL_DIR || path.resolve(process.cwd(), '../../data/uploads');
  const cacheRedis = new Redis({
    host: redisConnection.host,
    port: redisConnection.port,
    password: redisConnection.password,
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
  });
  cacheRedis.on('error', () => undefined);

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

        console.log(`[Worker] Sending to Python RAG service: ${pythonServiceBaseUrl}/api/v1/process-document`);
        const res = await fetch(`${pythonServiceBaseUrl}/api/v1/process-document`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            document_id: documentId,
            knowledge_base_id: knowledgeBaseId,
            filename: originalFilename,
            document_title: originalFilename,
            file_bytes_base64: fileBytes.toString('base64'),
            format,
            chunk_size: 800,
            chunk_overlap: 80,
          }),
          signal: AbortSignal.timeout(60000),
        });

        if (!res.ok) {
          const detail = await res.text();
          throw new Error(`Python RAG service returned HTTP ${res.status}: ${detail}`);
        }

        const data = (await res.json()) as {
          chunks: Array<{
            content: string;
            metadata: {
              chunk_index: number;
              page_number?: number;
              token_count: number;
              heading_path?: string[];
              parent_content?: string | null;
              [key: string]: unknown;
            };
            embedding?: number[];
          }>;
          collection_name: string;
        };

        const chunksToSave: ProcessedChunk[] = data.chunks.map((c) => ({
          chunkIndex: c.metadata.chunk_index,
          content: c.content,
          tokenCount: c.metadata.token_count,
          pageNumber: c.metadata.page_number,
          metadata: {
            ...c.metadata,
            headingPath: c.metadata.heading_path ?? [],
            parentContent: c.metadata.parent_content ?? undefined,
          },
          embedding: c.embedding,
        }));

        console.log(
          `[Worker] Python RAG service extracted & indexed ${chunksToSave.length} chunks in ChromaDB collection: ${data.collection_name}`,
        );

        await prisma.document.update({
          where: { id: documentId },
          data: { status: DocumentStatus.EMBEDDING },
        });

        await prisma.documentChunk.deleteMany({ where: { documentId } });

        for (const chunk of chunksToSave) {
          const created = await prisma.documentChunk.create({
            data: {
              documentId,
              chunkIndex: chunk.chunkIndex,
              content: chunk.content,
              tokenCount: chunk.tokenCount,
              pageNumber: chunk.pageNumber ?? 1,
              metadata: chunk.metadata as object,
            },
          });

          if (chunk.embedding && chunk.embedding.length === 384) {
            const vectorLiteral = `[${chunk.embedding.join(',')}]`;
            await prisma.$executeRaw`
              UPDATE document_chunks
              SET embedding = ${vectorLiteral}::vector
              WHERE id = ${created.id}
            `;
          }
        }

        const totalTokens = chunksToSave.reduce((acc, c) => acc + c.tokenCount, 0);

        await prisma.document.update({
          where: { id: documentId },
          data: {
            status: DocumentStatus.INDEXED,
            errorMessage: null,
          },
        });

        // Invalidate cached RAG responses for this knowledge base
        try {
          if (cacheRedis.status === 'wait') {
            await cacheRedis.connect();
          }
          const keysSetKey = `knowly:rag:keys:${knowledgeBaseId}`;
          const exactKeys = await cacheRedis.smembers(keysSetKey);
          const toDelete = [`knowly:rag:sem:${knowledgeBaseId}`, keysSetKey, ...exactKeys];
          if (toDelete.length > 0) {
            await cacheRedis.del(...toDelete);
          }
        } catch {
          // Cache invalidation is best-effort
        }

        console.log(`[Worker] Ingestion COMPLETE for "${originalFilename}" [${documentId}]`);
        console.log(`Chunks Saved: ${chunksToSave.length} | Total Tokens: ~${totalTokens}\n`);

        return {
          success: true,
          chunkCount: chunksToSave.length,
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
      concurrency: parseInt(process.env.WORKER_CONCURRENCY || '5', 10),
    },
  );

  worker.on('completed', (job, result) => {
    console.log(`[Worker] Job ${job.id} marked as COMPLETED. Result:`, result);
  });

  worker.on('failed', (job, err) => {
    console.error(`[Worker] Job ${job?.id} FAILED:`, err.message);
  });

  return worker;
}
