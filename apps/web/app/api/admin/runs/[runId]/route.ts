import { NextResponse } from 'next/server';
import { z } from 'zod';
import { recordAdminAuditLog, requireAdminApi } from '@/lib/auth/admin';
import { getAdminRunInspector } from '@/lib/telemetry/queries';

const UuidSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ runId: string }> }
) {
  const authRes = await requireAdminApi();
  if (!authRes.ok) return authRes.response;

  const { runId } = await context.params;
  if (!UuidSchema.safeParse(runId).success) {
    return NextResponse.json(
      { error: 'Invalid run UUID.', code: 'INVALID_RUN_ID' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const detail = await getAdminRunInspector({ runId });
  if (!detail) {
    return NextResponse.json(
      { error: 'Recommendation run not found.', code: 'RUN_NOT_FOUND' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  await recordAdminAuditLog({
    adminUserId: authRes.user.id,
    adminEmail: authRes.user.email,
    action: 'VIEW_RUN_TRACE',
    targetId: runId,
  });

  return NextResponse.json(detail, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
