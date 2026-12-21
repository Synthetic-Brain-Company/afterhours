import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="relative z-10 border-t" style={{ borderColor: 'var(--line)' }}>
      <div className="ah-wrap flex flex-col gap-3 py-6 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]"
          style={{ color: 'var(--muted)' }}
        >
          <span className="font-medium" style={{ color: 'var(--ink)' }}>
            Afterhours
          </span>
          <span className="ah-mono">Side A &middot; Non-commercial research</span>
        </div>

        <nav className="flex flex-wrap items-center gap-5 text-[13px]" aria-label="Footer">
          <Link
            href="/how-it-works"
            className="no-underline transition-colors hover:text-[#f4eee4]"
            style={{ color: 'var(--muted)' }}
          >
            How it works
          </Link>
          <Link
            href="/results"
            className="no-underline transition-colors hover:text-[#f4eee4]"
            style={{ color: 'var(--muted)' }}
          >
            Results
          </Link>
          <Link
            href="/how-it-works#privacy"
            className="no-underline transition-colors hover:text-[#f4eee4]"
            style={{ color: 'var(--muted)' }}
          >
            Privacy
          </Link>
        </nav>
      </div>
    </footer>
  );
}
