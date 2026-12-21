import Link from 'next/link';

export function SiteHeader({ active }: { active?: 'home' | 'how-it-works' | 'results' }) {
  return (
    <header
      className="sticky top-0 z-20 border-b"
      style={{
        backgroundColor: 'rgba(246, 245, 242, 0.94)',
        backdropFilter: 'blur(10px)',
        borderColor: 'var(--line)',
      }}
    >
      <div className="ah-wrap flex h-16 items-center justify-between gap-4">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 text-[18px] font-medium tracking-[-0.02em] no-underline"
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

        <nav className="flex items-center gap-0.5 sm:gap-2" aria-label="Main">
          <Link
            href="/how-it-works"
            className="whitespace-nowrap rounded-full px-2.5 py-2 text-[13.5px] font-medium no-underline transition-colors sm:px-3.5 sm:text-[14px]"
            style={{
              color: active === 'how-it-works' ? 'var(--ink)' : 'var(--muted)',
              backgroundColor: active === 'how-it-works' ? 'var(--surface)' : 'transparent',
            }}
          >
            How it works
          </Link>
          <Link
            href="/results"
            className="whitespace-nowrap rounded-full px-2.5 py-2 text-[13.5px] font-medium no-underline transition-colors sm:px-3.5 sm:text-[14px]"
            style={{
              color: active === 'results' ? 'var(--ink)' : 'var(--muted)',
              backgroundColor: active === 'results' ? 'var(--surface)' : 'transparent',
            }}
          >
            Results
          </Link>
        </nav>
      </div>
    </header>
  );
}
