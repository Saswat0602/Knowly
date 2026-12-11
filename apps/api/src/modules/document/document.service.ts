import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';
import { STORAGE_SERVICE, IStorageService } from '../storage/storage.interface';
import { VectorStoreService } from '../rag/vector-store.service';
import { RagCacheService } from '../rag/rag-cache.service';
import {
  DocumentDTO,
  DocumentFormat,
  DocumentStatus,
  DocumentMetadata,
  DocumentIngestionJobData,
  DocumentChunkDTO,
  ChunkMetadata,
  QueueName,
  SUPPORTED_MIME_TYPES,
  MAX_UPLOAD_FILE_SIZE_BYTES,
  UserRole,
} from '@knowly/shared';
import { UploadDocumentDto } from './document.dto';

const ALL_WORKSPACE_ROLES: UserRole[] = [
  UserRole.OWNER,
  UserRole.ADMIN,
  UserRole.MEMBER,
  UserRole.VIEWER,
];

@Injectable()
export class DocumentService {
  private readonly logger = new Logger(DocumentService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_SERVICE) private readonly storageService: IStorageService,
    @InjectQueue(QueueName.DOCUMENT_INGESTION)
    private readonly ingestionQueue: Queue<DocumentIngestionJobData>,
    private readonly vectorStore: VectorStoreService,
    private readonly ragCache: RagCacheService,
  ) {}

  async upload(
    file: Express.Multer.File,
    dto: UploadDocumentDto,
    organizationId?: string,
  ): Promise<DocumentDTO> {
    if (!file) {
      throw new BadRequestException('No file uploaded');
    }

    // 1. File Size Validation
    if (file.size > MAX_UPLOAD_FILE_SIZE_BYTES) {
      throw new BadRequestException(
        `File size exceeds maximum allowed limit of ${MAX_UPLOAD_FILE_SIZE_BYTES / (1024 * 1024)}MB`,
      );
    }

    // 2. Format / MIME Type Detection
    const detectedFormatStr = SUPPORTED_MIME_TYPES[file.mimetype];
    let detectedFormat: DocumentFormat;

    if (detectedFormatStr) {
      detectedFormat = detectedFormatStr as DocumentFormat;
    } else {
      // Fallback check extension
      const ext = file.originalname.split('.').pop()?.toLowerCase();
      if (ext === 'pdf') detectedFormat = DocumentFormat.PDF;
      else if (ext === 'docx') detectedFormat = DocumentFormat.DOCX;
      else if (ext === 'txt') detectedFormat = DocumentFormat.TXT;
      else if (ext === 'md' || ext === 'mdx') detectedFormat = DocumentFormat.MARKDOWN;
      else {
        throw new BadRequestException(
          `Unsupported file type '${file.mimetype}'. Supported formats: PDF, DOCX, TXT, Markdown`,
        );
      }
    }

    // 3. Verify Knowledge Base exists and belongs to the active workspace
    const kb = await this.prisma.knowledgeBase.findFirst({
      where: organizationId
        ? { id: dto.knowledgeBaseId, organizationId }
        : { id: dto.knowledgeBaseId },
    });

    if (!kb) {
      throw new NotFoundException(
        `Knowledge base with ID ${dto.knowledgeBaseId} not found`,
      );
    }

    // 4. Store file using Storage Service (Local disk or MinIO/S3)
    const storagePrefix = `kb_${dto.knowledgeBaseId}`;
    const uploadResult = await this.storageService.uploadFile(file, storagePrefix);

    const title = dto.title?.trim() || file.originalname;

    const metadata: DocumentMetadata = {
      fileSizeBytes: file.size,
      mimeType: file.mimetype,
      originalFilename: file.originalname,
    };

    // 5. Create Document record in PostgreSQL
    const allowedRoles =
      dto.allowedRoles && dto.allowedRoles.length > 0 ? dto.allowedRoles : ALL_WORKSPACE_ROLES;

    const doc = await this.prisma.document.create({
      data: {
        title,
        fileKey: uploadResult.fileKey,
        format: detectedFormat,
        status: DocumentStatus.PENDING,
        allowedRoles,
        knowledgeBaseId: dto.knowledgeBaseId,
        metadata: metadata as object,
      },
      include: {
        _count: {
          select: { chunks: true },
        },
      },
    });

    this.logger.log(
      `Document registered: "${doc.title}" [${doc.id}] with status PENDING`,
    );

    // 6. Enqueue BullMQ Background Ingestion Job (Step 5)
    try {
      const jobData: DocumentIngestionJobData = {
        documentId: doc.id,
        knowledgeBaseId: doc.knowledgeBaseId,
        organizationId: kb.organizationId,
        fileKey: doc.fileKey,
        format: detectedFormat,
        originalFilename: file.originalname,
      };

      await this.enqueueIngestionJob(jobData);
      await this.ragCache.invalidateKnowledgeBase(doc.knowledgeBaseId);
    } catch (err) {
      this.logger.error(
        `Failed to enqueue ingestion job for document ${doc.id}: ${err}`,
      );
    }

    return this.mapToDTO(doc, doc._count.chunks);
  }

  private async enqueueIngestionJob(jobData: DocumentIngestionJobData): Promise<void> {
    await this.ingestionQueue.add('process-document', jobData, {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
      removeOnComplete: 100,
      removeOnFail: 500,
    });
    this.logger.log(`Dispatched BullMQ ingestion job for document: ${jobData.documentId}`);
  }

  async listByKnowledgeBase(
    knowledgeBaseId: string,
    organizationId?: string,
    callerRole?: string,
  ): Promise<DocumentDTO[]> {
    const kb = await this.prisma.knowledgeBase.findFirst({
      where: organizationId ? { id: knowledgeBaseId, organizationId } : { id: knowledgeBaseId },
      select: { id: true },
    });
    if (!kb) {
      throw new NotFoundException(`Knowledge base with ID ${knowledgeBaseId} not found`);
    }

    const docs = await this.prisma.document.findMany({
      where: {
        knowledgeBaseId,
        ...(callerRole ? { allowedRoles: { has: callerRole } } : {}),
      },
      include: {
        _count: {
          select: { chunks: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return docs.map((d) => this.mapToDTO(d, d._count.chunks));
  }

  async findById(id: string, organizationId?: string, callerRole?: string): Promise<DocumentDTO> {
    const doc = await this.prisma.document.findFirst({
      where: {
        id,
        ...(organizationId ? { knowledgeBase: { organizationId } } : {}),
        ...(callerRole ? { allowedRoles: { has: callerRole } } : {}),
      },
      include: {
        _count: {
          select: { chunks: true },
        },
      },
    });

    if (!doc) {
      throw new NotFoundException(`Document with ID ${id} not found`);
    }

    return this.mapToDTO(doc, doc._count.chunks);
  }

  async getChunks(
    documentId: string,
    organizationId?: string,
    callerRole?: string,
  ): Promise<DocumentChunkDTO[]> {
    await this.findById(documentId, organizationId, callerRole);

    const chunks = await this.prisma.documentChunk.findMany({
      where: { documentId },
      orderBy: { chunkIndex: 'asc' },
    });

    return chunks.map((c) => ({
      id: c.id,
      documentId: c.documentId,
      content: c.content,
      chunkIndex: c.chunkIndex,
      tokenCount: c.tokenCount,
      pageNumber: c.pageNumber ?? undefined,
      metadata: (c.metadata as unknown as ChunkMetadata) ?? {
        chunkIndex: c.chunkIndex,
        tokenCount: c.tokenCount,
      },
      createdAt: c.createdAt.toISOString(),
    }));
  }

  async retryIngestion(id: string, organizationId?: string): Promise<DocumentDTO> {
    const doc = await this.prisma.document.findFirst({
      where: organizationId
        ? { id, knowledgeBase: { organizationId } }
        : { id },
      include: {
        knowledgeBase: { select: { organizationId: true } },
        _count: { select: { chunks: true } },
      },
    });

    if (!doc) {
      throw new NotFoundException(`Document with ID ${id} not found`);
    }

    const updated = await this.prisma.document.update({
      where: { id },
      data: {
        status: DocumentStatus.PENDING,
        errorMessage: null,
      },
      include: {
        _count: { select: { chunks: true } },
      },
    });

    const meta = (doc.metadata as Partial<DocumentMetadata>) ?? {};
    await this.enqueueIngestionJob({
      documentId: doc.id,
      knowledgeBaseId: doc.knowledgeBaseId,
      organizationId: doc.knowledgeBase.organizationId,
      fileKey: doc.fileKey,
      format: doc.format as DocumentFormat,
      originalFilename: meta.originalFilename || doc.title,
    });
    await this.ragCache.invalidateKnowledgeBase(doc.knowledgeBaseId);

    return this.mapToDTO(updated, updated._count.chunks);
  }

  async delete(id: string, organizationId?: string): Promise<{ success: boolean; id: string }> {
    const doc = await this.prisma.document.findFirst({
      where: organizationId
        ? { id, knowledgeBase: { organizationId } }
        : { id },
    });
    if (!doc) {
      throw new NotFoundException(`Document with ID ${id} not found`);
    }

    // Delete indexed vectors from ChromaDB
    await this.vectorStore.deleteDocumentVectors(doc.knowledgeBaseId, id);

    // Delete file from storage
    await this.storageService.deleteFile(doc.fileKey);

    // Delete record from DB (cascades to chunks)
    await this.prisma.document.delete({ where: { id } });
    await this.ragCache.invalidateKnowledgeBase(doc.knowledgeBaseId);

    this.logger.log(`Document deleted: ${id}`);
    return { success: true, id };
  }

  async updateAcl(
    id: string,
    allowedRoles: UserRole[],
    organizationId?: string,
  ): Promise<DocumentDTO> {
    const existing = await this.prisma.document.findFirst({
      where: organizationId ? { id, knowledgeBase: { organizationId } } : { id },
      select: { id: true, knowledgeBaseId: true },
    });
    if (!existing) {
      throw new NotFoundException(`Document with ID ${id} not found`);
    }

    const updated = await this.prisma.document.update({
      where: { id },
      data: { allowedRoles },
      include: { _count: { select: { chunks: true } } },
    });
    await this.ragCache.invalidateKnowledgeBase(existing.knowledgeBaseId);
    return this.mapToDTO(updated, updated._count.chunks);
  }

  private mapToDTO(
    doc: {
      id: string;
      title: string;
      fileKey: string;
      format: string;
      status: string;
      errorMessage: string | null;
      allowedRoles?: string[];
      metadata: unknown;
      knowledgeBaseId: string;
      createdAt: Date;
      updatedAt: Date;
    },
    chunkCount: number,
  ): DocumentDTO {
    return {
      id: doc.id,
      title: doc.title,
      knowledgeBaseId: doc.knowledgeBaseId,
      fileKey: doc.fileKey,
      format: doc.format as DocumentFormat,
      status: doc.status as DocumentStatus,
      errorMessage: doc.errorMessage ?? undefined,
      allowedRoles: (doc.allowedRoles as UserRole[] | undefined) ?? ALL_WORKSPACE_ROLES,
      metadata: (doc.metadata as DocumentMetadata) ?? {
        fileSizeBytes: 0,
        mimeType: 'application/octet-stream',
        originalFilename: doc.title,
      },
      chunkCount,
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  }
}

