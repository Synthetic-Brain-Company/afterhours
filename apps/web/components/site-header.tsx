import Link from 'next/link';

export function SiteHeader({ active }: { active?: 'home' | 'how-it-works' | 'results' }) {
  return (
    <header
      className="sticky top-0 z-30 border-b"
      style={{
        backgroundColor: 'rgba(12, 11, 10, 0.82)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
        borderColor: 'var(--line)',
      }}
    >
      <div className="ah-wrap flex h-16 items-center justify-between gap-4">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 text-[18px] font-medium tracking-[-0.025em] no-underline"
          style={{ color: 'var(--ink)' }}
        >
          <span className="ah-eq" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </span>
          Afterhours
          <span
            className="ah-mono hidden rounded-full border px-2 py-0.5 text-[10.5px] uppercase tracking-[0.08em] sm:inline"
            style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}
          >
            33⅓
          </span>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2" aria-label="Main">
          <Link
            href="/how-it-works"
            className="whitespace-nowrap rounded-full px-3 py-1.5 text-[13.5px] font-medium no-underline transition-colors"
            style={{
              color: active === 'how-it-works' ? 'var(--ink)' : 'var(--muted)',
              backgroundColor:
                active === 'how-it-works' ? 'rgba(244, 238, 228, 0.08)' : 'transparent',
            }}
          >
            How it works
          </Link>
          <Link
            href="/results"
            className="whitespace-nowrap rounded-full px-3 py-1.5 text-[13.5px] font-medium no-underline transition-colors"
            style={{
              color: active === 'results' ? 'var(--ink)' : 'var(--muted)',
              backgroundColor:
                active === 'results' ? 'rgba(244, 238, 228, 0.08)' : 'transparent',
            }}
          >
            Results
          </Link>
        </nav>
      </div>
    </header>
  );
}
