import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { STORAGE_SERVICE, IStorageService } from '../storage/storage.interface';
import {
  DocumentDTO,
  DocumentFormat,
  DocumentStatus,
  DocumentMetadata,
  SUPPORTED_MIME_TYPES,
  MAX_UPLOAD_FILE_SIZE_BYTES,
} from '@knowly/shared';
import { UploadDocumentDto } from './document.dto';

@Injectable()
export class DocumentService {
  private readonly logger = new Logger(DocumentService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_SERVICE) private readonly storageService: IStorageService,
  ) {}

  async upload(
    file: Express.Multer.File,
    dto: UploadDocumentDto,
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
      else if (ext === 'md') detectedFormat = DocumentFormat.MARKDOWN;
      else {
        throw new BadRequestException(
          `Unsupported file type '${file.mimetype}'. Supported formats: PDF, DOCX, TXT, Markdown`,
        );
      }
    }

    // 3. Verify Knowledge Base exists
    const kb = await this.prisma.knowledgeBase.findUnique({
      where: { id: dto.knowledgeBaseId },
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
    const doc = await this.prisma.document.create({
      data: {
        title,
        fileKey: uploadResult.fileKey,
        format: detectedFormat,
        status: DocumentStatus.PENDING,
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

    return this.mapToDTO(doc, doc._count.chunks);
  }

  async listByKnowledgeBase(knowledgeBaseId: string): Promise<DocumentDTO[]> {
    const docs = await this.prisma.document.findMany({
      where: { knowledgeBaseId },
      include: {
        _count: {
          select: { chunks: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return docs.map((d) => this.mapToDTO(d, d._count.chunks));
  }

  async findById(id: string): Promise<DocumentDTO> {
    const doc = await this.prisma.document.findUnique({
      where: { id },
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

  async delete(id: string): Promise<{ success: boolean; id: string }> {
    const doc = await this.prisma.document.findUnique({ where: { id } });
    if (!doc) {
      throw new NotFoundException(`Document with ID ${id} not found`);
    }

    // Delete file from storage
    await this.storageService.deleteFile(doc.fileKey);

    // Delete record from DB (cascades to chunks)
    await this.prisma.document.delete({ where: { id } });

    this.logger.log(`Document deleted: ${id}`);
    return { success: true, id };
  }

  private mapToDTO(
    doc: {
      id: string;
      title: string;
      fileKey: string;
      format: string;
      status: string;
      errorMessage: string | null;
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

