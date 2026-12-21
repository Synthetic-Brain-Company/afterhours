import type { ReactNode } from 'react';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';

export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <>
      <SiteHeader active="account" />
      <main className="relative flex min-h-[calc(100vh-134px)] items-center py-12">
        <div
          className="pointer-events-none absolute left-1/2 top-8 h-[320px] w-[520px] -translate-x-1/2 rounded-full blur-[110px]"
          style={{ background: 'radial-gradient(circle, rgba(127, 184, 150, 0.14), transparent 70%)' }}
          aria-hidden="true"
        />
        <div className="ah-wrap relative z-10 flex justify-center">
          <div className="ah-sleeve-card w-full max-w-[440px] p-6 sm:p-8">
            <h1 className="ah-serif text-[clamp(2rem,4vw,2.6rem)] leading-[1.04] tracking-[-0.02em]">
              {title}
            </h1>
            <p className="mt-2 text-[14.5px] leading-[1.55]" style={{ color: 'var(--muted)' }}>
              {subtitle}
            </p>
            <div className="mt-6">{children}</div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

export function GoogleIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
      />
    </svg>
  );
}
