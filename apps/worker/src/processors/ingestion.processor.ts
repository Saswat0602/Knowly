import * as fs from 'fs/promises';
import * as path from 'path';
import { Worker, Job } from 'bullmq';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import {
  QueueName,
  DocumentIngestionJobData,
  DocumentStatus,
  DocumentFormat,
} from '@knowly/shared';
import { prisma } from '@knowly/database';
import { RecursiveCharacterChunker } from '@knowly/rag';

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

export function createDocumentIngestionWorker(redisConnection: {
  host: string;
  port: number;
  password?: string;
}) {
  const localChunker = new RecursiveCharacterChunker({ chunkSize: 800, chunkOverlap: 80 });
  const rawRagUrl = (process.env.RAG_SERVICE_URL || 'http://localhost:8001').trim().replace(/\/+$/, '');
  const pythonServiceBaseUrl = rawRagUrl.endsWith('/api/v1')
    ? rawRagUrl.slice(0, -'/api/v1'.length)
    : rawRagUrl;
  const baseUploadDir =
    process.env.STORAGE_LOCAL_DIR ||
    path.resolve(process.cwd(), '../../data/uploads');

  const worker = new Worker<DocumentIngestionJobData>(
    QueueName.DOCUMENT_INGESTION,
    async (job: Job<DocumentIngestionJobData>) => {
      const { documentId, knowledgeBaseId, fileKey, format, originalFilename } = job.data;
      console.log(`\n======================================================`);
      console.log(`🤖 [Worker] Picked up Ingestion Job ${job.id}`);
      console.log(`📄 Document: ${originalFilename} [ID: ${documentId}] (Format: ${format})`);
      console.log(`======================================================`);

      try {
        // Step 1: Update status to EXTRACTING
        await prisma.document.update({
          where: { id: documentId },
          data: { status: DocumentStatus.EXTRACTING, errorMessage: null },
        });

        // Step 2: Read file from storage (S3/MinIO or local disk)
        const fileBytes = await loadDocumentBytes(fileKey, baseUploadDir);

        let chunksToSave: ProcessedChunk[] = [];
        let usedPythonService = false;

        // Step 3: Try Python RAG Service for extraction, chunking, and ChromaDB vector indexing
        try {
          console.log(`[Worker] Calling Python RAG service at: ${pythonServiceBaseUrl}/api/v1/process-document`);
          const res = await fetch(`${pythonServiceBaseUrl}/api/v1/process-document`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              document_id: documentId,
              knowledge_base_id: knowledgeBaseId,
              filename: originalFilename,
              file_bytes_base64: fileBytes.toString('base64'),
              format,
              chunk_size: 800,
              chunk_overlap: 80,
            }),
            signal: AbortSignal.timeout(30000), // 30s timeout
          });

          if (res.ok) {
            const data = (await res.json()) as {
              chunks: Array<{
                content: string;
                metadata: {
                  chunk_index: number;
                  page_number?: number;
                  token_count: number;
                  [key: string]: unknown;
                };
                embedding?: number[];
              }>;
              collection_name: string;
            };

            chunksToSave = data.chunks.map((c) => ({
              chunkIndex: c.metadata.chunk_index,
              content: c.content,
              tokenCount: c.metadata.token_count,
              pageNumber: c.metadata.page_number,
              metadata: c.metadata,
              embedding: c.embedding,
            }));

            usedPythonService = true;
            console.log(
              `✅ [Worker] Python RAG service extracted & indexed ${chunksToSave.length} chunks in ChromaDB collection: ${data.collection_name}`,
            );
          } else {
            console.warn(
              `⚠️ [Worker] Python RAG service returned status ${res.status}. Falling back to internal chunker.`,
            );
          }
        } catch (pyErr) {
          console.warn(
            `⚠️ [Worker] Python RAG service not reachable (${pyErr instanceof Error ? pyErr.message : pyErr}). Using fallback chunker.`,
          );
        }

        // Fallback: Internal Text Extraction & Chunking
        if (!usedPythonService) {
          console.log(`[Worker] Extracting text with fallback parser...`);
          let extractedText = '';

          if (format === DocumentFormat.TXT || format === DocumentFormat.MARKDOWN) {
            extractedText = fileBytes.toString('utf-8');
          } else {
            // If binary file and python is down, extract readable ASCII strings
            extractedText = fileBytes.toString('utf-8').replace(/[^\x20-\x7E\t\n\r]/g, ' ');
          }

          // Step 4: Update status to CHUNKING
          await prisma.document.update({
            where: { id: documentId },
            data: { status: DocumentStatus.CHUNKING },
          });

          const rawChunks = await localChunker.splitText(extractedText, { pageNumber: 1 });
          chunksToSave = rawChunks.map((rc) => ({
            chunkIndex: rc.chunkIndex,
            content: rc.content,
            tokenCount: rc.tokenCount,
            pageNumber: rc.metadata.pageNumber ?? 1,
            metadata: rc.metadata as unknown as Record<string, unknown>,
          }));
          console.log(`[Worker] Fallback chunker generated ${chunksToSave.length} chunks`);
        }

        // Step 5: Save chunks into PostgreSQL document_chunks table
        await prisma.document.update({
          where: { id: documentId },
          data: { status: DocumentStatus.CHUNKING },
        });

        // Delete any old chunks for this document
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

        // Step 6: Mark document as INDEXED
        const totalTokens = chunksToSave.reduce((acc, c) => acc + c.tokenCount, 0);

        await prisma.document.update({
          where: { id: documentId },
          data: {
            status: DocumentStatus.INDEXED,
            errorMessage: null,
          },
        });

        console.log(`🎉 [Worker] Ingestion COMPLETE for "${originalFilename}" [${documentId}]`);
        console.log(`📊 Chunks Saved: ${chunksToSave.length} | Total Tokens: ~${totalTokens}\n`);

        return {
          success: true,
          chunkCount: chunksToSave.length,
          totalTokens,
          indexedInChroma: usedPythonService,
        };
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : 'Unknown ingestion error';
        console.error(`❌ [Worker] Failed processing document ${documentId}:`, error);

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
