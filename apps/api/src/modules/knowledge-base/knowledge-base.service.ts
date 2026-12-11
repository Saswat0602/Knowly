import { Injectable, Inject, NotFoundException, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateKnowledgeBaseInput,
  UpdateKnowledgeBaseInput,
  KnowledgeBaseDTO,
  DEFAULT_WORKSPACE_ORG_ID,
} from '@knowly/shared';
import { STORAGE_SERVICE, IStorageService } from '../storage/storage.interface';
import { VectorStoreService } from '../rag/vector-store.service';
import { RagCacheService } from '../rag/rag-cache.service';

@Injectable()
export class KnowledgeBaseService {
  private readonly logger = new Logger(KnowledgeBaseService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_SERVICE) private readonly storageService: IStorageService,
    private readonly vectorStore: VectorStoreService,
    private readonly ragCache: RagCacheService,
  ) {}

  async ensureOrganization(organizationId?: string): Promise<string> {
    const orgId = organizationId || DEFAULT_WORKSPACE_ORG_ID;
    const existing = await this.prisma.organization.findUnique({
      where: { id: orgId },
    });
    if (!existing) {
      await this.prisma.organization.create({
        data: {
          id: orgId,
          name: 'Default Workspace',
          slug: `workspace-${orgId.slice(0, 8)}`,
        },
      });
    }
    return orgId;
  }

  private mapToDTO(
    kb: {
      id: string;
      name: string;
      description: string | null;
      systemPrompt?: string | null;
      defaultTemperature?: number | null;
      publicShareToken?: string | null;
      organizationId: string;
      createdAt: Date;
      updatedAt: Date;
    },
    documentCount: number,
  ): KnowledgeBaseDTO {
    return {
      id: kb.id,
      name: kb.name,
      description: kb.description ?? undefined,
      systemPrompt: kb.systemPrompt ?? undefined,
      defaultTemperature: kb.defaultTemperature ?? 0.2,
      publicShareToken: kb.publicShareToken ?? undefined,
      organizationId: kb.organizationId,
      documentCount,
      createdAt: kb.createdAt.toISOString(),
      updatedAt: kb.updatedAt.toISOString(),
    };
  }

  async list(organizationId?: string): Promise<KnowledgeBaseDTO[]> {
    const orgId = await this.ensureOrganization(organizationId);
    const kbs = await this.prisma.knowledgeBase.findMany({
      where: { organizationId: orgId },
      include: {
        _count: {
          select: { documents: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return kbs.map((kb) => this.mapToDTO(kb, kb._count.documents));
  }

  async findById(id: string, organizationId?: string): Promise<KnowledgeBaseDTO> {
    const kb = await this.prisma.knowledgeBase.findFirst({
      where: organizationId ? { id, organizationId } : { id },
      include: {
        _count: {
          select: { documents: true },
        },
      },
    });

    if (!kb) {
      throw new NotFoundException(`Knowledge base with ID ${id} not found`);
    }

    return this.mapToDTO(kb, kb._count.documents);
  }

  async create(data: CreateKnowledgeBaseInput, organizationId?: string): Promise<KnowledgeBaseDTO> {
    const orgId = await this.ensureOrganization(organizationId);
    const created = await this.prisma.knowledgeBase.create({
      data: {
        name: data.name,
        description: data.description,
        systemPrompt: data.systemPrompt?.trim() || null,
        defaultTemperature: data.defaultTemperature ?? 0.2,
        organizationId: orgId,
      },
    });

    return this.mapToDTO(created, 0);
  }

  async update(
    id: string,
    data: UpdateKnowledgeBaseInput,
    organizationId?: string,
  ): Promise<KnowledgeBaseDTO> {
    await this.findById(id, organizationId);

    const updated = await this.prisma.knowledgeBase.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.systemPrompt !== undefined
          ? { systemPrompt: data.systemPrompt?.trim() || null }
          : {}),
        ...(data.defaultTemperature !== undefined
          ? { defaultTemperature: data.defaultTemperature ?? 0.2 }
          : {}),
      },
      include: {
        _count: {
          select: { documents: true },
        },
      },
    });

    if (data.systemPrompt !== undefined || data.defaultTemperature !== undefined) {
      await this.ragCache.invalidateKnowledgeBase(id);
    }

    return this.mapToDTO(updated, updated._count.documents);
  }

  async generateShareToken(id: string, organizationId?: string): Promise<KnowledgeBaseDTO> {
    await this.findById(id, organizationId);
    const token = `kbs_${randomBytes(20).toString('base64url')}`;
    const updated = await this.prisma.knowledgeBase.update({
      where: { id },
      data: { publicShareToken: token },
      include: { _count: { select: { documents: true } } },
    });
    return this.mapToDTO(updated, updated._count.documents);
  }

  async revokeShareToken(id: string, organizationId?: string): Promise<KnowledgeBaseDTO> {
    await this.findById(id, organizationId);
    const updated = await this.prisma.knowledgeBase.update({
      where: { id },
      data: { publicShareToken: null },
      include: { _count: { select: { documents: true } } },
    });
    return this.mapToDTO(updated, updated._count.documents);
  }

  async delete(id: string, organizationId?: string): Promise<{ success: boolean; id: string }> {
    await this.findById(id, organizationId);

    // 1. Delete entire ChromaDB collection for this KB
    await this.vectorStore.deleteCollection(id);

    // 2. Delete stored document files
    const docs = await this.prisma.document.findMany({
      where: { knowledgeBaseId: id },
      select: { fileKey: true },
    });
    await Promise.all(docs.map((doc) => this.storageService.deleteFile(doc.fileKey)));

    // 3. Delete KB in PostgreSQL (cascades to documents & chunks)
    await this.prisma.knowledgeBase.delete({ where: { id } });
    await this.ragCache.invalidateKnowledgeBase(id);

    this.logger.log(`Knowledge base deleted: ${id} (${docs.length} document files removed)`);
    return { success: true, id };
  }
}

