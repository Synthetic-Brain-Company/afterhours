import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth/admin';
import { listAdminRuns, resolveDateWindow } from '@/lib/telemetry/queries';

export async function GET(request: Request) {
  const authRes = await requireAdminApi();
  if (!authRes.ok) return authRes.response;

  const { searchParams } = new URL(request.url);
  const window = resolveDateWindow({
    from: searchParams.get('from'),
    to: searchParams.get('to'),
    days: searchParams.get('days') ? Number(searchParams.get('days')) : 30,
  });

  const minRatingRaw = searchParams.get('minRating');
  const hasRefRaw = searchParams.get('hasReference');

  const data = await listAdminRuns({
    ...window,
    page: searchParams.get('page') ? Number(searchParams.get('page')) : 1,
    pageSize: searchParams.get('pageSize') ? Number(searchParams.get('pageSize')) : 25,
    q: searchParams.get('q') ?? undefined,
    algorithmVersion: searchParams.get('algorithmVersion') ?? undefined,
    model: searchParams.get('model') ?? undefined,
    backend: searchParams.get('backend') ?? undefined,
    status: searchParams.get('status') ?? undefined,
    listeningMode: searchParams.get('listeningMode') ?? undefined,
    hasReference: hasRefRaw === 'true' || hasRefRaw === 'false' ? hasRefRaw : '',
    minRating: minRatingRaw ? Number(minRatingRaw) : null,
  });

  return NextResponse.json(data, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
