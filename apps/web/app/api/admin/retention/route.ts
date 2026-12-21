import { NextResponse } from 'next/server';
import { constantTimeEqual } from '@/lib/security/crypto';
import { recordAdminAuditLog, requireAdminApi } from '@/lib/auth/admin';
import { runRetentionCleanup } from '@/lib/telemetry/retention';

function verifyCronSecret(request: Request): boolean {
  const expected = (process.env.RETENTION_CRON_SECRET || process.env.CRON_SECRET || '').trim();
  if (expected.length < 16) return false;
  const authHeader = request.headers.get('authorization') || '';
  const prefix = 'Bearer ';
  if (!authHeader.startsWith(prefix)) return false;
  const provided = authHeader.slice(prefix.length).trim();
  return constantTimeEqual(provided, expected);
}

/**
 * Scheduled retention cleanup trigger (Vercel Cron / external scheduler with Bearer secret).
 */
export async function GET(request: Request) {
  if (!verifyCronSecret(request)) {
    return NextResponse.json(
      { error: 'Unauthorized', code: 'UNAUTHORIZED' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  const summary = await runRetentionCleanup();
  return NextResponse.json({ ok: true, summary }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * Manual retention cleanup triggered by a verified administrator from /admin.
 */
export async function POST() {
  const authRes = await requireAdminApi();
  if (!authRes.ok) return authRes.response;

  const summary = await runRetentionCleanup();
  await recordAdminAuditLog({
    adminUserId: authRes.user.id,
    adminEmail: authRes.user.email,
    action: 'RUN_RETENTION_CLEANUP',
    targetId: summary.executedAt,
    metadata: { ...summary },
  });

  return NextResponse.json({ ok: true, summary }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
