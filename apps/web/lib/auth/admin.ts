import { NextResponse } from 'next/server';
import { neon } from '@neondatabase/serverless';
import { getVerifiedUser, type AuthenticatedUser } from './server';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function parseAdminAllowlist(raw: string | undefined = process.env.ADMIN_EMAILS): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((entry) => normalizeEmail(entry))
    .filter((entry) => entry.includes('@'));
}

export function isEmailInAllowlist(email: string, allowlist: string[]): boolean {
  const normalized = normalizeEmail(email);
  if (!normalized || allowlist.length === 0) return false;
  return allowlist.includes(normalized);
}

export type AdminAuthResult =
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; status: 401 | 403; reason: 'unauthenticated' | 'email_unverified' | 'forbidden' };

/**
 * Verifies Neon Managed Better Auth session, verified email status, and ADMIN_EMAILS allowlist.
 * Never trusts client-supplied headers, query params, roles, or user IDs.
 */
export async function requireAdminUser(opts?: {
  getUser?: () => Promise<AuthenticatedUser | null>;
  allowlistRaw?: string;
}): Promise<AdminAuthResult> {
  const user = await (opts?.getUser ? opts.getUser() : getVerifiedUser());
  if (!user) {
    return { ok: false, status: 401, reason: 'unauthenticated' };
  }
  if (!user.emailVerified) {
    return { ok: false, status: 403, reason: 'email_unverified' };
  }
  const allowlist = parseAdminAllowlist(opts?.allowlistRaw);
  if (!isEmailInAllowlist(user.email, allowlist)) {
    return { ok: false, status: 403, reason: 'forbidden' };
  }
  return { ok: true, user };
}

export async function requireAdminApi(): Promise<
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; response: NextResponse }
> {
  const res = await requireAdminUser();
  if (res.ok) return res;

  const message =
    res.reason === 'unauthenticated'
      ? 'Authentication required.'
      : res.reason === 'email_unverified'
      ? 'Administrator email must be verified before accessing this resource.'
      : 'Administrator access denied.';

  return {
    ok: false,
    response: NextResponse.json(
      { error: message, code: res.reason.toUpperCase() },
      { status: res.status, headers: { 'Cache-Control': 'no-store' } }
    ),
  };
}

export async function recordAdminAuditLog(opts: {
  adminUserId: string;
  adminEmail: string;
  action: string;
  targetId?: string | null;
  metadata?: Record<string, unknown> | null;
}): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) return;
  try {
    const sql = neon(url);
    await sql.query(
      `
      INSERT INTO admin_audit_logs (admin_user_id, admin_email, action, target_id, metadata_json)
      VALUES ($1::uuid, $2, $3, $4, $5::jsonb)
      `,
      [
        opts.adminUserId,
        normalizeEmail(opts.adminEmail),
        opts.action,
        opts.targetId ?? null,
        opts.metadata ? JSON.stringify(opts.metadata) : null,
      ]
    );
  } catch {
    // Audit logging should not crash read views on transient DB errors.
  }
}
