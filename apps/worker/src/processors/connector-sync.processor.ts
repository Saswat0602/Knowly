import * as crypto from 'crypto';
import { Worker, Job } from 'bullmq';
import {
  ConnectorSyncJobData,
  ConnectorType,
  DocumentFormat,
  DocumentStatus,
  QueueName,
} from '@knowly/shared';
import { prisma } from '@knowly/database';
import {
  createWorkerRedisClient,
  indexDocumentBytes,
  resolvePythonServiceBaseUrl,
  storeConnectorFile,
} from './document-indexer.helper';

interface SyncPage {
  sourceUrl: string;
  title: string;
  markdown: string;
}

async function callPythonExtractor(
  pythonBaseUrl: string,
  endpoint: 'extract-url' | 'extract-notion' | 'extract-gdrive',
  body: Record<string, unknown>,
): Promise<SyncPage[]> {
  const res = await fetch(`${pythonBaseUrl}/api/v1/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) {
    throw new Error(`Python ${endpoint} returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    pages?: Array<{ url: string; title: string; markdown: string }>;
  };
  return (data.pages ?? []).map((p) => ({
    sourceUrl: p.url,
    title: p.title,
    markdown: p.markdown,
  }));
}

async function fetchGithubMarkdownFiles(config: Record<string, unknown>): Promise<SyncPage[]> {
  const repo = String(config.repo ?? '').trim();
  const branch = String(config.branch ?? 'main').trim() || 'main';
  const maxFiles = Math.min(Number(config.maxFiles ?? 20) || 20, 25);

  const treeRes = await fetch(
    `https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Knowly-Connector/1.0',
      },
      signal: AbortSignal.timeout(20000),
    },
  );
  if (!treeRes.ok) {
    throw new Error(`GitHub API returned HTTP ${treeRes.status} for ${repo}@${branch}`);
  }

  const treeData = (await treeRes.json()) as {
    tree?: Array<{ path: string; type: string }>;
  };

  const candidates = (treeData.tree ?? [])
    .filter(
      (item) =>
        item.type === 'blob' && /\.(md|mdx|txt)$/i.test(item.path),
    )
    .slice(0, maxFiles);

  const pages: SyncPage[] = [];
  for (const file of candidates) {
    const rawUrl = `https://raw.githubusercontent.com/${repo}/${branch}/${file.path}`;
    const fileRes = await fetch(rawUrl, { signal: AbortSignal.timeout(15000) });
    if (!fileRes.ok) continue;
    const text = (await fileRes.text()).trim();
    if (!text) continue;
    pages.push({
      sourceUrl: `https://github.com/${repo}/blob/${branch}/${file.path}`,
      title: `${repo}:${file.path}`,
      markdown: text,
    });
  }

  return pages;
}

/**
 * BullMQ worker synchronizing Web URL, Sitemap, and GitHub connectors with
 * SHA-256 contentChecksum deduplication so unchanged documents are skipped.
 */
export function createConnectorSyncWorker(redisConnection: {
  host: string;
  port: number;
  password?: string;
}) {
  const pythonServiceBaseUrl = resolvePythonServiceBaseUrl();
  const cacheRedis = createWorkerRedisClient(redisConnection);

  const worker = new Worker<ConnectorSyncJobData>(
    QueueName.CONNECTOR_SYNC,
    async (job: Job<ConnectorSyncJobData>) => {
      const { connectorId, knowledgeBaseId } = job.data;
      const connector = await prisma.dataConnector.findUnique({ where: { id: connectorId } });
      if (!connector) return { skipped: true };

      await prisma.dataConnector.update({
        where: { id: connectorId },
        data: { status: 'SYNCING', lastError: null },
      });

      try {
        const cfg =
          connector.config && typeof connector.config === 'object'
            ? (connector.config as Record<string, unknown>)
            : {};

        let pages: SyncPage[] = [];
        if (connector.type === ConnectorType.WEB_URL) {
          pages = await callPythonExtractor(pythonServiceBaseUrl, 'extract-url', {
            url: String(cfg.url ?? ''),
            is_sitemap: false,
            max_pages: 1,
          });
        } else if (connector.type === ConnectorType.SITEMAP) {
          pages = await callPythonExtractor(pythonServiceBaseUrl, 'extract-url', {
            url: String(cfg.url ?? ''),
            is_sitemap: true,
            max_pages: Number(cfg.maxPages ?? 10) || 10,
          });
        } else if (connector.type === ConnectorType.GITHUB) {
          pages = await fetchGithubMarkdownFiles(cfg);
        } else if (connector.type === ConnectorType.NOTION) {
          pages = await callPythonExtractor(pythonServiceBaseUrl, 'extract-notion', {
            api_token: String(cfg.apiToken ?? ''),
            database_id: typeof cfg.databaseId === 'string' ? cfg.databaseId : undefined,
            page_ids: Array.isArray(cfg.pageIds) ? cfg.pageIds : undefined,
            max_pages: Number(cfg.maxPages ?? 15) || 15,
          });
        } else if (connector.type === ConnectorType.GOOGLE_DRIVE) {
          pages = await callPythonExtractor(pythonServiceBaseUrl, 'extract-gdrive', {
            access_token: String(cfg.accessToken ?? ''),
            folder_id: String(cfg.folderId ?? ''),
            max_files: Number(cfg.maxFiles ?? 15) || 15,
          });
        }

        let indexedCount = 0;
        let skippedCount = 0;

        for (const page of pages) {
          const buf = Buffer.from(page.markdown, 'utf-8');
          const checksum = crypto.createHash('sha256').update(buf).digest('hex');

          const existing = await prisma.document.findFirst({
            where: { knowledgeBaseId, sourceUrl: page.sourceUrl },
          });

          if (
            existing &&
            existing.contentChecksum === checksum &&
            existing.status === DocumentStatus.INDEXED
          ) {
            skippedCount += 1;
            continue;
          }

          const filename = `${page.title.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60)}.md`;
          const fileKey = await storeConnectorFile(knowledgeBaseId, filename, buf);

          const doc = existing
            ? await prisma.document.update({
                where: { id: existing.id },
                data: {
                  title: page.title,
                  fileKey,
                  format: DocumentFormat.MARKDOWN,
                  status: DocumentStatus.EXTRACTING,
                  contentChecksum: checksum,
                  connectorId,
                  errorMessage: null,
                  metadata: {
                    fileSizeBytes: buf.length,
                    mimeType: 'text/markdown',
                    originalFilename: filename,
                    checksum,
                  },
                },
              })
            : await prisma.document.create({
                data: {
                  title: page.title,
                  fileKey,
                  format: DocumentFormat.MARKDOWN,
                  status: DocumentStatus.EXTRACTING,
                  knowledgeBaseId,
                  sourceUrl: page.sourceUrl,
                  contentChecksum: checksum,
                  connectorId,
                  metadata: {
                    fileSizeBytes: buf.length,
                    mimeType: 'text/markdown',
                    originalFilename: filename,
                    checksum,
                  },
                },
              });

          await indexDocumentBytes({
            documentId: doc.id,
            knowledgeBaseId,
            filename: page.title,
            format: DocumentFormat.MARKDOWN,
            fileBytes: buf,
            pythonServiceBaseUrl,
            cacheRedis,
          });
          indexedCount += 1;
        }

        await prisma.dataConnector.update({
          where: { id: connectorId },
          data: { status: 'IDLE', lastSyncAt: new Date(), lastError: null },
        });

        console.log(
          `[ConnectorWorker] Synced "${connector.name}": ${indexedCount} indexed, ${skippedCount} unchanged`,
        );
        return { indexedCount, skippedCount };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Connector sync failed';
        await prisma.dataConnector.update({
          where: { id: connectorId },
          data: { status: 'FAILED', lastError: msg },
        });
        throw err;
      }
    },
    { connection: redisConnection, concurrency: 1 },
  );

  return worker;
}

