import { Injectable, Logger } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export interface EncryptedSecretPayload {
  encryptedApiKey: string;
  iv: string;
  authTag: string;
}

const DEV_FALLBACK_SEED = 'knowly-local-dev-vault-key-do-not-use-in-prod';

/**
 * Provides authenticated AES-256-GCM encryption for workspace provider credentials.
 */
@Injectable()
export class CryptoVaultService {
  private readonly logger = new Logger(CryptoVaultService.name);
  private warnedDevFallback = false;

  private resolveMasterKey(): Buffer {
    const raw = process.env.VAULT_ENCRYPTION_KEY?.trim();
    if (!raw || raw.length < 16) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error(
          'VAULT_ENCRYPTION_KEY (at least 16 chars or 64-char hex) must be configured in production',
        );
      }
      if (!this.warnedDevFallback) {
        this.logger.warn(
          'VAULT_ENCRYPTION_KEY unset; using ephemeral development fallback key for Key Vault.',
        );
        this.warnedDevFallback = true;
      }
      return createHash('sha256').update(DEV_FALLBACK_SEED).digest();
    }

    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      return Buffer.from(raw, 'hex');
    }

    try {
      const b64 = Buffer.from(raw, 'base64');
      if (b64.length === 32 && b64.toString('base64') === raw) {
        return b64;
      }
    } catch {
      // Fall through to SHA-256 key derivation
    }

    return createHash('sha256').update(raw).digest();
  }

  encrypt(plaintext: string): EncryptedSecretPayload {
    const key = this.resolveMasterKey();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return {
      encryptedApiKey: encrypted.toString('base64'),
      iv: iv.toString('base64'),
      authTag: authTag.toString('base64'),
    };
  }

  decrypt(payload: EncryptedSecretPayload): string {
    const key = this.resolveMasterKey();
    const iv = Buffer.from(payload.iv, 'base64');
    const authTag = Buffer.from(payload.authTag, 'base64');
    const ciphertext = Buffer.from(payload.encryptedApiKey, 'base64');

    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  }

  maskApiKey(rawKey?: string | null): string | undefined {
    const clean = rawKey?.trim();
    if (!clean) return undefined;
    if (clean.length <= 8) return '***';
    return `${clean.slice(0, 3)}...${clean.slice(-4)}`;
  }
}

