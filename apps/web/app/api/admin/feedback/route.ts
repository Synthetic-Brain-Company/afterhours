import { NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth/admin';
import { listAdminFeedback, resolveDateWindow } from '@/lib/telemetry/queries';

export async function GET(request: Request) {
  const authRes = await requireAdminApi();
  if (!authRes.ok) return authRes.response;

  const { searchParams } = new URL(request.url);
  const window = resolveDateWindow({
    from: searchParams.get('from'),
    to: searchParams.get('to'),
    days: searchParams.get('days') ? Number(searchParams.get('days')) : 30,
  });

  const thumbsRaw = searchParams.get('thumbs');
  const minR = searchParams.get('minRating');
  const maxR = searchParams.get('maxRating');

  const data = await listAdminFeedback({
    ...window,
    page: searchParams.get('page') ? Number(searchParams.get('page')) : 1,
    pageSize: searchParams.get('pageSize') ? Number(searchParams.get('pageSize')) : 25,
    thumbs: thumbsRaw === 'up' || thumbsRaw === 'down' ? thumbsRaw : '',
    minRating: minR ? Number(minR) : null,
    maxRating: maxR ? Number(maxR) : null,
    algorithmVersion: searchParams.get('algorithmVersion') ?? undefined,
    genre: searchParams.get('genre') ?? undefined,
  });

  return NextResponse.json(data, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
