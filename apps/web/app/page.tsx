import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { DiscoveryStudio } from '@/components/discovery-studio';

export default function HomePage() {
  return (
    <>
      <SiteHeader active="home" />

      <main id="top" className="flex items-center py-8 sm:py-12 lg:py-14">
        <div className="ah-wrap-narrow flex flex-col gap-6">
          <div className="flex flex-col items-center text-center">
            <p
              className="mb-3 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[12.5px] font-medium"
              style={{
                borderColor: 'var(--line)',
                backgroundColor: 'var(--surface)',
                color: 'var(--muted)',
              }}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: 'var(--accent)' }}
                aria-hidden="true"
              />
              No account &middot; No tracking
            </p>

            <h1
              className="text-[clamp(2rem,4.4vw,3.35rem)] font-medium leading-[1.06] tracking-[-0.035em]"
              style={{ color: 'var(--ink)' }}
            >
              Find music by how it feels.
            </h1>

            <p
              className="mt-3 max-w-[46ch] text-[16px] leading-[1.55] sm:text-[17px]"
              style={{ color: 'var(--muted)' }}
            >
              Name a song, an artist, or a mood. Get a sequenced listening arc built on music
              psychology research.
            </p>
          </div>

          <DiscoveryStudio />

          <div className="text-center">
            <Link
              href="/how-it-works"
              className="inline-flex items-center gap-1.5 text-[14px] font-medium no-underline hover:underline"
              style={{ color: 'var(--muted)' }}
            >
              How we map, rank, and sequence music
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </main>

      <SiteFooter />
    </>
  );
}
