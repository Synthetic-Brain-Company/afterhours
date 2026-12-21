import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth/admin';
import { getModelAndAlgorithmAnalytics, resolveDateWindow } from '@/lib/telemetry/queries';

export async function GET(request: Request) {
  const authRes = await requireAdminApi();
  if (!authRes.ok) return authRes.response;

  const { searchParams } = new URL(request.url);
  const window = resolveDateWindow({
    from: searchParams.get('from'),
    to: searchParams.get('to'),
    days: searchParams.get('days') ? Number(searchParams.get('days')) : 30,
  });

  const data = await getModelAndAlgorithmAnalytics({
    ...window,
    modelFilter: searchParams.get('model') ?? undefined,
  });

  return NextResponse.json(
    { ...data, range: window },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
