import { NextResponse } from 'next/server';
import { recordAdminAuditLog, requireAdminApi } from '@/lib/auth/admin';
import {
  buildWeeklyDatasetExport,
  formatExportCsv,
  formatExportJsonl,
} from '@/lib/telemetry/export';
import { resolveDateWindow } from '@/lib/telemetry/queries';

export async function GET(request: Request) {
  const authRes = await requireAdminApi();
  if (!authRes.ok) return authRes.response;

  const { searchParams } = new URL(request.url);
  const format = (searchParams.get('format') || 'json').toLowerCase();
  if (!['json', 'jsonl', 'csv'].includes(format)) {
    return NextResponse.json(
      { error: 'Supported export formats: json, jsonl, csv.', code: 'INVALID_FORMAT' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const window = resolveDateWindow({
    from: searchParams.get('from'),
    to: searchParams.get('to'),
    days: searchParams.get('days') ? Number(searchParams.get('days')) : 7,
  });

  const dataset = await buildWeeklyDatasetExport(window);

  await recordAdminAuditLog({
    adminUserId: authRes.user.id,
    adminEmail: authRes.user.email,
    action: 'EXPORT_DATASET',
    targetId: `${format}:${window.from.slice(0, 10)}..${window.to.slice(0, 10)}`,
    metadata: {
      format,
      run_count: dataset.manifest.run_count,
      feedback_count: dataset.manifest.feedback_count,
    },
  });

  const dateTag = new Date().toISOString().slice(0, 10);
  if (format === 'csv') {
    return new NextResponse(formatExportCsv(dataset), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="afterhours-intelligence-${dateTag}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  if (format === 'jsonl') {
    return new NextResponse(formatExportJsonl(dataset), {
      status: 200,
      headers: {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Content-Disposition': `attachment; filename="afterhours-intelligence-${dateTag}.jsonl"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  return new NextResponse(JSON.stringify(dataset, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="afterhours-intelligence-${dateTag}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}
