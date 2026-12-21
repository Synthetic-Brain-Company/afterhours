import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="border-t" style={{ borderColor: 'var(--line)' }}>
      <div className="ah-wrap flex flex-col gap-4 py-8 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px]" style={{ color: 'var(--muted)' }}>
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-medium no-underline"
            style={{ color: 'var(--ink)' }}
          >
            <span className="ah-mark" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
            </span>
            Afterhours
          </Link>
          <span>&copy; 2026 &middot; Non-commercial research</span>
        </div>

        <nav className="flex flex-wrap items-center gap-5 text-[14px]" aria-label="Footer">
          <Link href="/how-it-works" className="no-underline hover:underline" style={{ color: 'var(--muted)' }}>
            How it works
          </Link>
          <Link href="/results" className="no-underline hover:underline" style={{ color: 'var(--muted)' }}>
            Results
          </Link>
          <Link href="/how-it-works#privacy" className="no-underline hover:underline" style={{ color: 'var(--muted)' }}>
            Privacy
          </Link>
        </nav>
      </div>
    </footer>
  );
}
