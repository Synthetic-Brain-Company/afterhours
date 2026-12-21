import Link from 'next/link';

export function SiteHeader({ active }: { active?: 'home' | 'how-it-works' | 'results' | 'account' }) {
  return (
    <header
      className="sticky top-0 z-30 border-b"
      style={{
        backgroundColor: 'rgba(12, 13, 12, 0.84)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
        borderColor: 'var(--line)',
      }}
    >
      <div className="ah-wrap flex h-16 items-center justify-between gap-2 sm:gap-4">
        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-2 text-[17px] font-medium tracking-[-0.025em] no-underline sm:gap-2.5 sm:text-[18px]"
          style={{ color: 'var(--ink)' }}
        >
          <span className="ah-eq" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </span>
          Afterhours
        </Link>

        <nav className="flex items-center gap-0.5 sm:gap-2" aria-label="Main">
          <Link
            href="/how-it-works"
            className="whitespace-nowrap rounded-full px-2.5 py-1.5 text-[12.5px] font-medium no-underline transition-colors sm:px-3 sm:text-[13.5px]"
            style={{
              color: active === 'how-it-works' ? 'var(--ink)' : 'var(--muted)',
              backgroundColor:
                active === 'how-it-works' ? 'rgba(238, 240, 236, 0.08)' : 'transparent',
            }}
          >
            How it works
          </Link>
          <Link
            href="/results"
            className="whitespace-nowrap rounded-full px-2.5 py-1.5 text-[12.5px] font-medium no-underline transition-colors sm:px-3 sm:text-[13.5px]"
            style={{
              color: active === 'results' ? 'var(--ink)' : 'var(--muted)',
              backgroundColor:
                active === 'results' ? 'rgba(238, 240, 236, 0.08)' : 'transparent',
            }}
          >
            Results
          </Link>
          <Link
            href="/account"
            className="whitespace-nowrap rounded-full px-2.5 py-1.5 text-[12.5px] font-medium no-underline transition-colors sm:px-3 sm:text-[13.5px]"
            style={{
              color: active === 'account' ? 'var(--ink)' : 'var(--muted)',
              backgroundColor:
                active === 'account' ? 'rgba(238, 240, 236, 0.08)' : 'transparent',
            }}
          >
            Account
          </Link>
        </nav>
      </div>
    </header>
  );
}
