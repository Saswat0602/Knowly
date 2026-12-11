import { Injectable } from '@nestjs/common';
import type {
  LLMProviderType,
  UserLLMConfigDTO,
  WorkspaceProviderConfigDTO,
} from '@knowly/shared';
import { PrismaService } from '../prisma/prisma.service';
import { CryptoVaultService } from './crypto-vault.service';

export interface UpsertVaultProviderInput {
  provider: LLMProviderType;
  apiKey?: string;
  model?: string;
  baseURL?: string;
  monthlyBudgetUsd?: number | null;
}

/**
 * Manages organization-wide encrypted LLM provider settings stored in PostgreSQL.
 */
@Injectable()
export class VaultService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cryptoVault: CryptoVaultService,
  ) {}

  private mapToDTO(row: {
    id: string;
    organizationId: string;
    provider: string;
    model: string | null;
    baseURL: string | null;
    encryptedApiKey: string | null;
    maskedKey: string | null;
    monthlyBudgetUsd: number | null;
    updatedAt: Date;
  }): WorkspaceProviderConfigDTO {
    return {
      id: row.id,
      organizationId: row.organizationId,
      provider: row.provider as LLMProviderType,
      model: row.model ?? undefined,
      baseURL: row.baseURL ?? undefined,
      hasApiKey: Boolean(row.encryptedApiKey),
      maskedApiKey: row.maskedKey ?? undefined,
      monthlyBudgetUsd: row.monthlyBudgetUsd ?? undefined,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async getPublicConfig(organizationId: string): Promise<WorkspaceProviderConfigDTO | null> {
    const row = await this.prisma.workspaceProviderConfig.findUnique({
      where: { organizationId },
    });
    return row ? this.mapToDTO(row) : null;
  }

  async upsertConfig(
    organizationId: string,
    input: UpsertVaultProviderInput,
  ): Promise<WorkspaceProviderConfigDTO> {
    const existing = await this.prisma.workspaceProviderConfig.findUnique({
      where: { organizationId },
    });

    const trimmedKey = input.apiKey?.trim();
    const secretPatch = trimmedKey
      ? {
          ...this.cryptoVault.encrypt(trimmedKey),
          maskedKey: this.cryptoVault.maskApiKey(trimmedKey) ?? null,
        }
      : {
          encryptedApiKey: existing?.encryptedApiKey ?? null,
          iv: existing?.iv ?? null,
          authTag: existing?.authTag ?? null,
          maskedKey: existing?.maskedKey ?? null,
        };

    const row = await this.prisma.workspaceProviderConfig.upsert({
      where: { organizationId },
      create: {
        organizationId,
        provider: input.provider,
        model: input.model?.trim() || null,
        baseURL: input.baseURL?.trim() || null,
        monthlyBudgetUsd: input.monthlyBudgetUsd ?? null,
        ...secretPatch,
      },
      update: {
        provider: input.provider,
        model: input.model !== undefined ? input.model.trim() || null : existing?.model ?? null,
        baseURL:
          input.baseURL !== undefined ? input.baseURL.trim() || null : existing?.baseURL ?? null,
        ...(input.monthlyBudgetUsd !== undefined
          ? { monthlyBudgetUsd: input.monthlyBudgetUsd }
          : {}),
        ...secretPatch,
      },
    });

    return this.mapToDTO(row);
  }

  async deleteConfig(organizationId: string): Promise<{ success: boolean }> {
    await this.prisma.workspaceProviderConfig
      .delete({ where: { organizationId } })
      .catch(() => undefined);
    return { success: true };
  }

  async resolveDecryptedConfig(
    organizationId?: string,
  ): Promise<{ llmConfig: UserLLMConfigDTO; monthlyBudgetUsd?: number } | null> {
    if (!organizationId) return null;

    const row = await this.prisma.workspaceProviderConfig.findUnique({
      where: { organizationId },
    });
    if (!row) return null;

    let apiKey: string | undefined;
    if (row.encryptedApiKey && row.iv && row.authTag) {
      apiKey = this.cryptoVault.decrypt({
        encryptedApiKey: row.encryptedApiKey,
        iv: row.iv,
        authTag: row.authTag,
      });
    }

    return {
      llmConfig: {
        provider: row.provider as LLMProviderType,
        apiKey,
        model: row.model ?? undefined,
        baseURL: row.baseURL ?? undefined,
      },
      monthlyBudgetUsd: row.monthlyBudgetUsd ?? undefined,
    };
  }
}

