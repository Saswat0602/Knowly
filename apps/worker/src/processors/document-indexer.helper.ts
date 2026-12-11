import * as fs from 'fs/promises';
import * as path from 'path';
import Redis from 'ioredis';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { DocumentFormat, DocumentStatus } from '@knowly/shared';
import { prisma } from '@knowly/database';

export interface ProcessedChunk {
  chunkIndex: number;
  content: string;
  tokenCount: number;
  pageNumber?: number;
  metadata: Record<string, unknown>;
  embedding?: number[];
}

export function resolvePythonServiceBaseUrl(): string {
  const rawRagUrl = (process.env.RAG_SERVICE_URL || 'http://localhost:8001')
    .trim()
    .replace(/\/+$/, '');
  return rawRagUrl.endsWith('/api/v1')
    ? rawRagUrl.slice(0, -'/api/v1'.length)
    : rawRagUrl;
}

export function createWorkerRedisClient(redisConnection: {
  host: string;
  port: number;
  password?: string;
}): Redis {
  const client = new Redis({
    host: redisConnection.host,
    port: redisConnection.port,
    password: redisConnection.password,
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
  });
  client.on('error', () => undefined);
  return client;
}

export async function invalidateKbCache(cacheRedis: Redis, knowledgeBaseId: string): Promise<void> {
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
}

export async function storeConnectorFile(
  knowledgeBaseId: string,
  filename: string,
  contentBuffer: Buffer,
): Promise<string> {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const fileKey = `kb_${knowledgeBaseId}/${Date.now()}-${safeName}`;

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
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: fileKey,
        Body: contentBuffer,
        ContentType: 'text/markdown',
      }),
    );
    return fileKey;
  }

  const baseUploadDir =
    process.env.STORAGE_LOCAL_DIR || path.resolve(process.cwd(), '../../data/uploads');
  const fullPath = path.join(baseUploadDir, fileKey);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, contentBuffer);
  return fileKey;
}

/**
 * Shared ingestion helper: calls Python `/process-document`, persists chunks & 384-dim pgvector
 * embeddings in PostgreSQL, marks document INDEXED, and invalidates KB Redis cache.
 */
export async function indexDocumentBytes(params: {
  documentId: string;
  knowledgeBaseId: string;
  filename: string;
  format: DocumentFormat | string;
  fileBytes: Buffer;
  pythonServiceBaseUrl: string;
  cacheRedis: Redis;
}): Promise<{ chunkCount: number; totalTokens: number }> {
  const kb = await prisma.knowledgeBase.findUnique({
    where: { id: params.knowledgeBaseId },
    select: {
      embeddingProvider: true,
      embeddingModel: true,
      embeddingDimensions: true,
    },
  });

  const res = await fetch(`${params.pythonServiceBaseUrl}/api/v1/process-document`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      document_id: params.documentId,
      knowledge_base_id: params.knowledgeBaseId,
      filename: params.filename,
      document_title: params.filename,
      file_bytes_base64: params.fileBytes.toString('base64'),
      format: params.format,
      chunk_size: 800,
      chunk_overlap: 80,
      embedding_provider: kb?.embeddingProvider ?? 'local',
      embedding_model: kb?.embeddingModel ?? 'all-MiniLM-L6-v2',
      embedding_dimensions: kb?.embeddingDimensions ?? 384,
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

  await prisma.document.update({
    where: { id: params.documentId },
    data: { status: DocumentStatus.EMBEDDING },
  });

  await prisma.documentChunk.deleteMany({ where: { documentId: params.documentId } });

  for (const chunk of chunksToSave) {
    const created = await prisma.documentChunk.create({
      data: {
        documentId: params.documentId,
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
    where: { id: params.documentId },
    data: { status: DocumentStatus.INDEXED, errorMessage: null },
  });

  await invalidateKbCache(params.cacheRedis, params.knowledgeBaseId);

  return { chunkCount: chunksToSave.length, totalTokens };
}

