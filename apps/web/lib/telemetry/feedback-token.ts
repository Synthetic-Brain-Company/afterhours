import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const DEFAULT_TTL_SECONDS = 60 * 60 * 24; // 24 hours within browser session

function resolveFeedbackSigningKey(rawSecret?: string): Buffer {
  const raw = (
    rawSecret ??
    process.env.FEEDBACK_TOKEN_SECRET ??
    process.env.TOKEN_ENCRYPTION_KEY ??
    process.env.NEON_AUTH_COOKIE_SECRET ??
    ''
  ).trim();

  if (raw.length < 16) {
    throw new Error(
      'FEEDBACK_TOKEN_SECRET (or TOKEN_ENCRYPTION_KEY / NEON_AUTH_COOKIE_SECRET) is required to sign feedback tokens.'
    );
  }
  return createHash('sha256').update(`afterhours:feedback:${raw}`).digest();
}

function computeSignature(key: Buffer, runId: string, expiresAtEpochSec: number): string {
  return createHmac('sha256', key)
    .update(`${runId}:${expiresAtEpochSec}`)
    .digest('base64url');
}

/**
 * Generates an unguessable, run-scoped HMAC token allowing one anonymous visitor session
 * to submit or update feedback for `runId` without cookies, login, or tracking identity.
 */
export function signFeedbackToken(
  runId: string,
  opts?: { secret?: string; ttlSeconds?: number; nowMs?: number }
): string {
  const key = resolveFeedbackSigningKey(opts?.secret);
  const nowSec = Math.floor((opts?.nowMs ?? Date.now()) / 1000);
  const expiresAt = nowSec + (opts?.ttlSeconds ?? DEFAULT_TTL_SECONDS);
  const sig = computeSignature(key, runId, expiresAt);
  return `v1.${expiresAt}.${sig}`;
}

export function verifyFeedbackToken(
  token: string,
  runId: string,
  opts?: { secret?: string; nowMs?: number }
): boolean {
  if (!token || !runId) return false;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return false;

  const expiresAt = Number(parts[1]);
  if (!Number.isInteger(expiresAt) || expiresAt <= 0) return false;

  const nowSec = Math.floor((opts?.nowMs ?? Date.now()) / 1000);
  if (nowSec > expiresAt) return false;

  const key = resolveFeedbackSigningKey(opts?.secret);
  const expected = computeSignature(key, runId, expiresAt);
  const bufActual = Buffer.from(parts[2]);
  const bufExpected = Buffer.from(expected);
  if (bufActual.length !== bufExpected.length) return false;
  return timingSafeEqual(bufActual, bufExpected);
}
