import Link from 'next/link';
import { redirect } from 'next/navigation';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { AdminDashboardClient } from '@/components/admin/admin-dashboard-client';
import type { AdminTabId } from '@/components/admin/admin-shell';
import { recordAdminAuditLog, requireAdminUser } from '@/lib/auth/admin';
import { getAdminOverview, listAdminRuns, resolveDateWindow } from '@/lib/telemetry/queries';
import { getRetentionConfig } from '@/lib/telemetry/runs';

export const dynamic = 'force-dynamic';

const VALID_TABS = new Set<AdminTabId>([
  'overview',
  'runs',
  'models',
  'algorithms',
  'feedback',
  'tracks',
  'export',
]);

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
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
            <h1 className="ah-serif text-[2.2rem]">403 — Administrator Access Required</h1>
            <p className="mt-3 text-[15px]" style={{ color: 'var(--muted)' }}>
              {authRes.reason === 'email_unverified'
                ? 'Your account email must be verified before administrator tools can be unlocked.'
                : 'This area is restricted to authorized Afterhours administrators.'}
            </p>
            <div className="mt-6 flex gap-3">
              <Link href="/" className="ah-btn-secondary no-underline">Back to discovery</Link>
              <Link href="/account" className="ah-btn-primary no-underline">Account</Link>
            </div>
          </div>
        </main>
        <SiteFooter />
      </>
    );
  }

  const sp = await searchParams;
  const initialTab: AdminTabId =
    sp?.tab && VALID_TABS.has(sp.tab as AdminTabId) ? (sp.tab as AdminTabId) : 'overview';

  const window = resolveDateWindow({ days: 30 });
  const [overview, runs] = await Promise.all([
    getAdminOverview(window),
    listAdminRuns({ ...window, page: 1, pageSize: 20 }),
  ]);

  await recordAdminAuditLog({
    adminUserId: authRes.user.id,
    adminEmail: authRes.user.email,
    action: 'OPEN_ADMIN_DASHBOARD',
  });

  return (
    <AdminDashboardClient
      adminEmail={authRes.user.email}
      initialOverview={overview}
      initialRuns={runs}
      retentionConfig={getRetentionConfig()}
      initialTab={initialTab}
    />
  );
}
