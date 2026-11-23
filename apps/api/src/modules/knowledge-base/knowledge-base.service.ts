import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateKnowledgeBaseInput, KnowledgeBaseDTO } from '@knowly/shared';

@Injectable()
export class KnowledgeBaseService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string): Promise<KnowledgeBaseDTO[]> {
    const kbs = await this.prisma.knowledgeBase.findMany({
      where: { organizationId },
      include: {
        _count: {
          select: { documents: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return kbs.map((kb) => ({
      id: kb.id,
      name: kb.name,
      description: kb.description ?? undefined,
      organizationId: kb.organizationId,
      documentCount: kb._count.documents,
      createdAt: kb.createdAt.toISOString(),
      updatedAt: kb.updatedAt.toISOString(),
    }));
  }

  async findById(id: string): Promise<KnowledgeBaseDTO> {
    const kb = await this.prisma.knowledgeBase.findUnique({
      where: { id },
      include: {
        _count: {
          select: { documents: true },
        },
      },
    });

    if (!kb) {
      throw new NotFoundException(`Knowledge base with ID ${id} not found`);
    }

    return {
      id: kb.id,
      name: kb.name,
      description: kb.description ?? undefined,
      organizationId: kb.organizationId,
      documentCount: kb._count.documents,
      createdAt: kb.createdAt.toISOString(),
      updatedAt: kb.updatedAt.toISOString(),
    };
  }

  async create(data: CreateKnowledgeBaseInput, organizationId: string): Promise<KnowledgeBaseDTO> {
    const created = await this.prisma.knowledgeBase.create({
      data: {
        name: data.name,
        description: data.description,
        organizationId,
      },
    });

    return {
      id: created.id,
      name: created.name,
      description: created.description ?? undefined,
      organizationId: created.organizationId,
      documentCount: 0,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  }
}

