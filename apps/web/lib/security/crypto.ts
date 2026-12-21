import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const VERSION = 'v1';

/**
 * Derives a 32-byte encryption key from TOKEN_ENCRYPTION_KEY (base64, hex, or passphrase).
 * Throws clearly if missing or too short so tokens are never stored weakly or in plaintext.
 */
export function resolveEncryptionKey(
  rawKey: string | undefined = process.env.TOKEN_ENCRYPTION_KEY
): Buffer {
  const trimmed = rawKey?.trim();
  if (!trimmed) {
    throw new Error('TOKEN_ENCRYPTION_KEY is required on the server to encrypt music tokens.');
  }
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  const b64 = Buffer.from(trimmed, 'base64');
  if (b64.length === 32 && trimmed.length >= 43) {
    return b64;
  }
  if (trimmed.length < 32) {
    throw new Error('TOKEN_ENCRYPTION_KEY must be at least 32 characters (or 32-byte base64/hex).');
  }
  return createHash('sha256').update(trimmed).digest();
}

/**
 * Authenticated AES-256-GCM encryption: returns `v1:<iv>:<authTag>:<ciphertext>` (base64url).
 */
export function encryptSecret(plaintext: string, rawKey?: string): string {
  const key = resolveEncryptionKey(rawKey);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${VERSION}:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptSecret(envelope: string, rawKey?: string): string {
  const parts = envelope.split(':');
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error('Invalid encrypted token envelope.');
  }
  const key = resolveEncryptionKey(rawKey);
  const iv = Buffer.from(parts[1], 'base64url');
  const tag = Buffer.from(parts[2], 'base64url');
  const ciphertext = Buffer.from(parts[3], 'base64url');
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

export function generateOAuthState(): string {
  return randomBytes(32).toString('base64url');
}

export function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}
