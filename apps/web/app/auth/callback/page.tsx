'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { authClient } from '@/lib/auth/client';
import { AuthShell } from '@/components/auth/auth-shell';

export default function AuthCallbackPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data, error: sessionErr } = await authClient.getSession();
        if (!active) return;
        if (sessionErr || !data?.user) {
          setError(sessionErr?.message ?? 'Could not restore your session after sign-in.');
          return;
        }
        router.replace('/account');
        router.refresh();
      } catch {
        if (active) setError('Unexpected error while completing sign-in.');
      }
    })();
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <AuthShell title="Signing you in" subtitle="Completing authentication with Neon Auth.">
      {error ? (
        <div className="flex flex-col gap-4">
          <p role="alert" className="text-[13.5px]" style={{ color: '#f28b82' }}>
            {error}
          </p>
          <Link href="/auth/sign-in" className="ah-btn-primary w-full justify-center no-underline">
            Return to sign in
          </Link>
        </div>
      ) : (
        <div className="inline-flex items-center gap-2 text-[14px]" style={{ color: 'var(--muted)' }}>
          <Loader2 className="h-4 w-4 animate-spin" />
          Restoring session...
        </div>
      )}
    </AuthShell>
  );
}
