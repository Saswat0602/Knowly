import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CryptoVaultService } from './crypto-vault.service';
import { VaultService } from './vault.service';
import type { PrismaService } from '../prisma/prisma.service';

describe('CryptoVaultService & VaultService', () => {
  it('encrypts and decrypts API secrets using AES-256-GCM with unique IVs', () => {
    const prevKey = process.env.VAULT_ENCRYPTION_KEY;
    process.env.VAULT_ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

    try {
      const vault = new CryptoVaultService();
      const enc1 = vault.encrypt('sk-ant-secret-key-998877');
      const enc2 = vault.encrypt('sk-ant-secret-key-998877');

      assert.notEqual(enc1.iv, enc2.iv);
      assert.notEqual(enc1.encryptedApiKey, enc2.encryptedApiKey);
      assert.equal(vault.decrypt(enc1), 'sk-ant-secret-key-998877');
      assert.equal(vault.decrypt(enc2), 'sk-ant-secret-key-998877');
      assert.equal(vault.maskApiKey('sk-ant-secret-key-998877'), 'sk-...8877');

      assert.throws(() =>
        vault.decrypt({
          ...enc1,
          authTag: Buffer.from('0000000000000000').toString('base64'),
        }),
      );
    } finally {
      if (prevKey === undefined) delete process.env.VAULT_ENCRYPTION_KEY;
      else process.env.VAULT_ENCRYPTION_KEY = prevKey;
    }
  });

  it('fails loudly in production when VAULT_ENCRYPTION_KEY is missing', () => {
    const prevEnv = process.env.NODE_ENV;
    const prevKey = process.env.VAULT_ENCRYPTION_KEY;
    process.env.NODE_ENV = 'production';
    delete process.env.VAULT_ENCRYPTION_KEY;

    try {
      const vault = new CryptoVaultService();
      assert.throws(() => vault.encrypt('sk-prod-key'), /VAULT_ENCRYPTION_KEY/);
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevKey !== undefined) process.env.VAULT_ENCRYPTION_KEY = prevKey;
    }
  });

  it('VaultService returns masked config publicly and decrypts cleanly internally', async () => {
    let savedRow: Record<string, unknown> | undefined;
    const mockPrisma = {
      workspaceProviderConfig: {
        findUnique: async () => savedRow ?? null,
        upsert: async ({ create }: { create: Record<string, unknown> }) => {
          savedRow = {
            id: 'vault-1',
            ...create,
            updatedAt: new Date('2026-12-11T10:00:00Z'),
          };
          return savedRow;
        },
      },
    } as unknown as PrismaService;

    const cryptoVault = new CryptoVaultService();
    const service = new VaultService(mockPrisma, cryptoVault);

    const publicDto = await service.upsertConfig('org-1', {
      provider: 'openai',
      apiKey: 'sk-proj-test-secret-4242',
      model: 'gpt-4o-mini',
      monthlyBudgetUsd: 25,
    });

    assert.equal(publicDto.hasApiKey, true);
    assert.equal(publicDto.maskedApiKey, 'sk-...4242');
    assert.equal('encryptedApiKey' in publicDto, false);

    const decrypted = await service.resolveDecryptedConfig('org-1');
    assert.equal(decrypted?.llmConfig.apiKey, 'sk-proj-test-secret-4242');
    assert.equal(decrypted?.monthlyBudgetUsd, 25);
  });
});

