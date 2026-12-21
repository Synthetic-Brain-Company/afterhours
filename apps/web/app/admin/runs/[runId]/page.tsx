import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { RunInspectorClient } from '@/components/admin/run-inspector-client';
import { recordAdminAuditLog, requireAdminUser } from '@/lib/auth/admin';
import { getAdminRunInspector } from '@/lib/telemetry/queries';

export const dynamic = 'force-dynamic';

export default async function AdminRunDetailPage({
  params,
}: {
  params: Promise<{ runId: string }>;
}) {
  const authRes = await requireAdminUser();
  if (!authRes.ok) {
    if (authRes.reason === 'unauthenticated') {
      redirect('/auth/sign-in?redirectTo=/admin');
    }
    return (
      <>
        <SiteHeader />
        <main className="py-16">
          <div className="ah-wrap-narrow rounded-2xl border p-8" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
            <h1 className="ah-serif text-[2rem]">403 — Access Denied</h1>
            <p className="mt-2 text-[14.5px]" style={{ color: 'var(--muted)' }}>
              Verified administrator credentials are required to inspect recommendation traces.
            </p>
            <Link href="/" className="ah-btn-secondary mt-5 no-underline">Back to home</Link>
          </div>
        </main>
        <SiteFooter />
      </>
    );
  }

  const { runId } = await params;
  if (!z.string().uuid().safeParse(runId).success) {
    notFound();
  }

  const detail = await getAdminRunInspector({ runId });
  if (!detail) {
    notFound();
  }

  await recordAdminAuditLog({
    adminUserId: authRes.user.id,
    adminEmail: authRes.user.email,
    action: 'VIEW_RUN_TRACE',
    targetId: runId,
  });

  return (
    <>
      <SiteHeader />
      <main className="py-10 sm:py-14">
        <div className="ah-wrap">
          <RunInspectorClient data={detail} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
