import { Injectable, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
import type { ApiKeyDTO, CreateApiKeyResponseDTO } from '@knowly/shared';
import { PrismaService } from '../prisma/prisma.service';

export interface ValidatedApiKeyContext {
  apiKeyId: string;
  organizationId: string;
  scopes: string[];
}

const DEFAULT_API_KEY_SCOPES = ['rag:read', 'rag:write', 'mcp:read', 'docs:write'];

@Injectable()
export class ApiKeyService {
  constructor(private readonly prisma: PrismaService) {}

  static hashRawKey(rawKey: string): string {
    return crypto.createHash('sha256').update(rawKey).digest('hex');
  }

  private mapToDTO(row: {
    id: string;
    name: string;
    keyPrefix: string;
    scopes: string[];
    lastUsedAt: Date | null;
    expiresAt: Date | null;
    revokedAt: Date | null;
    createdAt: Date;
  }): ApiKeyDTO {
    return {
      id: row.id,
      name: row.name,
      keyPrefix: row.keyPrefix,
      scopes: row.scopes,
      lastUsedAt: row.lastUsedAt?.toISOString(),
      expiresAt: row.expiresAt?.toISOString(),
      revokedAt: row.revokedAt?.toISOString(),
      createdAt: row.createdAt.toISOString(),
    };
  }

  async create(params: {
    organizationId: string;
    name: string;
    scopes?: string[];
    expiresInDays?: number;
  }): Promise<CreateApiKeyResponseDTO> {
    const rawSecret = crypto.randomBytes(24).toString('hex');
    const rawKey = `kn_live_${rawSecret}`;
    const keyPrefix = rawKey.slice(0, 14);
    const keyHash = ApiKeyService.hashRawKey(rawKey);
    const expiresAt =
      params.expiresInDays && params.expiresInDays > 0
        ? new Date(Date.now() + params.expiresInDays * 86_400_000)
        : null;

    const created = await this.prisma.apiKey.create({
      data: {
        organizationId: params.organizationId,
        name: params.name.trim(),
        keyPrefix,
        keyHash,
        scopes: params.scopes?.length ? params.scopes : DEFAULT_API_KEY_SCOPES,
        expiresAt,
      },
    });

    return {
      apiKey: this.mapToDTO(created),
      rawKey,
    };
  }

  async listByOrganization(organizationId: string): Promise<ApiKeyDTO[]> {
    const rows = await this.prisma.apiKey.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.mapToDTO(r));
  }

  async revoke(id: string, organizationId: string): Promise<{ success: boolean; id: string }> {
    const existing = await this.prisma.apiKey.findFirst({
      where: { id, organizationId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException(`API key with ID ${id} not found`);
    }
    await this.prisma.apiKey.update({
      where: { id },
      data: { revokedAt: new Date() },
    });
    return { success: true, id };
  }

  async validateRawKey(rawKey: string): Promise<ValidatedApiKeyContext | null> {
    const keyHash = ApiKeyService.hashRawKey(rawKey);
    const record = await this.prisma.apiKey.findUnique({
      where: { keyHash },
      select: {
        id: true,
        organizationId: true,
        scopes: true,
        revokedAt: true,
        expiresAt: true,
      },
    });

    if (!record || record.revokedAt) {
      return null;
    }
    if (record.expiresAt && record.expiresAt.getTime() <= Date.now()) {
      return null;
    }

    // Best-effort non-blocking lastUsedAt update
    void this.prisma.apiKey
      .update({
        where: { id: record.id },
        data: { lastUsedAt: new Date() },
      })
      .catch(() => undefined);

    return {
      apiKeyId: record.id,
      organizationId: record.organizationId,
      scopes: record.scopes,
    };
  }
}

