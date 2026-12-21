'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import {
  EPHEMERAL_EXTRACTION_KEY,
  EPHEMERAL_SESSION_KEY,
} from '@/lib/preview-catalogue';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';

export default function ResultsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    try {
      window.sessionStorage.removeItem(EPHEMERAL_EXTRACTION_KEY);
      window.sessionStorage.removeItem(EPHEMERAL_SESSION_KEY);
    } catch {
      // ignore
    }
  }, []);

  return (
    <>
      <SiteHeader active="results" />
      <main className="py-20">
        <div className="ah-wrap-narrow flex flex-col items-start gap-5">
          <h1 className="ah-serif text-[clamp(2rem,4vw,3rem)] leading-tight">
            Could not display saved results
          </h1>
          <p className="text-[15px]" style={{ color: 'var(--muted)' }}>
            Cleared temporary session data cleanly. Start a fresh sequence or retry loading sample matches.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/" className="ah-btn-primary no-underline">
              Back to discovery
            </Link>
            <button
              type="button"
              onClick={reset}
              className="inline-flex cursor-pointer items-center rounded-full border px-5 py-2.5 text-[14px] font-medium"
              style={{
                borderColor: 'var(--line-strong)',
                backgroundColor: 'transparent',
                color: 'var(--ink)',
              }}
            >
              Retry
            </button>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
