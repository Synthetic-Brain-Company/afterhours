import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { CircumplexPlot } from '@/components/circumplex-plot';

const SCIENCE_PLOT_POINTS = [
  { label: 'Long Blue Light', valence: 0.41, arousal: 0.34, active: true, labelAnchor: 'end' as const, labelDx: -14, labelDy: 2 },
  { label: 'Holocene', valence: 0.46, arousal: 0.39, active: false, labelAnchor: 'start' as const, labelDx: 8, labelDy: -16 },
  { label: 'Mystery of Love', valence: 0.58, arousal: 0.38, active: false, labelAnchor: 'start' as const, labelDx: 10, labelDy: -2 },
  { label: 'Bloom', valence: 0.66, arousal: 0.33, active: false, labelAnchor: 'start' as const, labelDx: 10, labelDy: 22 },
  { label: 'Tension', valence: 0.24, arousal: 0.76, active: false, labelAnchor: 'end' as const, labelDx: -10, labelDy: 4 },
  { label: 'Power', valence: 0.68, arousal: 0.78, active: false, labelAnchor: 'start' as const, labelDx: 10, labelDy: 4 },
];

const RESEARCH_MODELS = [
  {
    citation: 'Russell, 1980',
    title: 'Circumplex Model of Affect',
    body: 'Plots recordings across valence and arousal so adjacent tracks shift cleanly.',
  },
  {
    citation: 'Zentner et al., 2008',
    title: 'Geneva Emotional Music Scale',
    body: 'Separates nine musical feelings: wonder, transcendence, tenderness, nostalgia, peacefulness, power, joyful activation, tension, and sadness.',
  },
  {
    citation: 'Rentfrow et al., 2011',
    title: 'MUSIC Model',
    body: 'Measures mellow, unpretentious, sophisticated, intense, and contemporary sonic style independent of genre names.',
  },
  {
    citation: 'Saarikallio, 2008',
    title: 'Music Mood Regulation',
    body: 'Governs sequence pacing across four listener strategies: match, maintain, change, or process.',
  },
  {
    citation: 'Barrett et al., 2010',
    title: 'Music-Evoked Nostalgia',
    body: 'Pairs acoustic warmth with release-era context instead of confusing melancholy with depression.',
  },
];

const SCORING_WEIGHTS = [
  { name: 'Emotional fit', detail: 'Active-dimension distance across valence, arousal, and GEMS-9', weight: '0.40' },
  { name: 'Musical texture', detail: 'Tempo, energy, acousticness, instrumentation, and MUSIC-5 axes', weight: '0.36' },
  { name: 'Genre and era', detail: 'Applied when a genre, language, country, or decade is requested', weight: '0.14' },
  { name: 'Artist diversity', detail: 'Balances familiarity with distinct artists across the arc', weight: '0.10' },
];

const PIPELINE_STEPS = [
  {
    step: '01',
    title: 'In-browser intent extraction',
    detail: 'Quantized Transformers.js (~23 MB, Apache-2.0) runs via WebGPU or WebAssembly with a deterministic rule fallback.',
  },
  {
    step: '02',
    title: 'Reference lookup',
    detail: 'Matches title and artist directly in PostgreSQL, checking our global index and MusicBrainz before falling back.',
  },
  {
    step: '03',
    title: 'Hybrid two-layer retrieval',
    detail: 'Combines HNSW vector nearest neighbors, cultural/genre facets, and AcousticBrainz features across 1,156 enriched tracks and 2,092 indexed recordings.',
  },
  {
    step: '04',
    title: 'Calibrated ranking and diversity',
    detail: 'Weights only active traits, removes duplicate covers or remixes, and spaces repeated artists.',
  },
  {
    step: '05',
    title: 'Arc sequencing',
    detail: 'Orders tracks around the anchor recording so tempo and energy evolve coherently from track one to the close.',
  },
  {
    step: '06',
    title: 'Spotify delivery',
    detail: 'Opens verified Spotify search links without login, or creates playlists inside an optional connected account.',
  },
];

export default function HowItWorksPage() {
  return (
    <>
      <SiteHeader active="how-it-works" />

      <main id="top">
        {/* Intro */}
        <section className="py-16 sm:py-24">
          <div className="ah-wrap">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-[13.5px] font-medium no-underline transition-colors hover:text-[#eef0ec]"
              style={{ color: 'var(--muted)' }}
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Composer
            </Link>

            <h1 className="ah-serif mt-6 max-w-[16ch] text-[clamp(2.8rem,6vw,4.6rem)] leading-[0.99] tracking-[-0.028em]">
              How Afterhours sequences music
            </h1>

            <p
              className="mt-6 max-w-[58ch] text-[17px] leading-[1.65]"
              style={{ color: 'var(--ink-soft)' }}
            >
              Browser-local AI weights (~23 MB) extract preferences without sending prompts to
              external models. Search and sequencing run across 1,156 analyzed tracks and 2,092
              indexed recordings.
            </p>

            <nav className="mt-8 flex flex-wrap items-center gap-6 text-[13.5px]" aria-label="Sections">
              <a href="#science" className="no-underline transition-colors hover:text-[#eef0ec]" style={{ color: 'var(--muted)' }}>
                Psychology models
              </a>
              <a href="#engine" className="no-underline transition-colors hover:text-[#eef0ec]" style={{ color: 'var(--muted)' }}>
                Scoring and pipeline
              </a>
              <a href="#privacy" className="no-underline transition-colors hover:text-[#eef0ec]" style={{ color: 'var(--muted)' }}>
                Privacy and limits
              </a>
            </nav>
          </div>
        </section>

        {/* Research foundation */}
        <section id="science" className="border-t py-16 sm:py-24" style={{ borderColor: 'var(--line)' }}>
          <div className="ah-wrap grid gap-14 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-7">
              <h2 className="ah-serif text-[clamp(2rem,3.8vw,3rem)] leading-[1.06] tracking-[-0.02em]">
                Five psychology models
              </h2>
              <p className="mt-3 max-w-[54ch] text-[15px] leading-[1.6]" style={{ color: 'var(--muted)' }}>
                Musical taste is never used to diagnose personality or mental health. Acoustic folk
                anchors sit beside tension and power coordinates on the right to illustrate
                valence-arousal spacing.
              </p>

              <dl className="mt-10 divide-y border-y" style={{ borderColor: 'var(--line)' }}>
                {RESEARCH_MODELS.map((model) => (
                  <div
                    key={model.title}
                    className="grid gap-1.5 py-5 sm:grid-cols-[150px_1fr] sm:gap-6"
                    style={{ borderColor: 'var(--line)' }}
                  >
                    <dt className="ah-mono pt-0.5 text-[12px]" style={{ color: 'var(--muted)' }}>
                      {model.citation}
                    </dt>
                    <dd>
                      <h3 className="text-[16px] font-medium" style={{ color: 'var(--ink)' }}>
                        {model.title}
                      </h3>
                      <p className="mt-1 text-[14.5px] leading-[1.6]" style={{ color: 'var(--muted)' }}>
                        {model.body}
                      </p>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="lg:sticky lg:top-24 lg:col-span-5">
              <CircumplexPlot
                points={SCIENCE_PLOT_POINTS}
                ariaLabel="Circumplex plot showing Long Blue Light and nearby tracks by valence and arousal"
              />
            </div>
          </div>
        </section>

        {/* Hybrid scoring & pipeline */}
        <section id="engine" className="border-t py-16 sm:py-24" style={{ borderColor: 'var(--line)' }}>
          <div className="ah-wrap grid gap-16 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5">
              <h2 className="ah-serif text-[clamp(2rem,3.8vw,3rem)] leading-[1.06] tracking-[-0.02em]">
                Calibrated weights
              </h2>
              <p className="mt-3 text-[15px] leading-[1.6]" style={{ color: 'var(--muted)' }}>
                Weights renormalize automatically when optional facets are omitted, so unmentioned
                traits never bias results.
              </p>

              <dl className="mt-8 divide-y border-y" style={{ borderColor: 'var(--line)' }}>
                {SCORING_WEIGHTS.map((row) => (
                  <div
                    key={row.name}
                    className="flex items-baseline justify-between gap-6 py-4"
                    style={{ borderColor: 'var(--line)' }}
                  >
                    <div>
                      <dt className="text-[15.5px] font-medium" style={{ color: 'var(--ink)' }}>
                        {row.name}
                      </dt>
                      <dd className="mt-0.5 text-[13.5px] leading-[1.5]" style={{ color: 'var(--muted)' }}>
                        {row.detail}
                      </dd>
                    </div>
                    <span
                      className="ah-mono shrink-0 text-[15px] tabular-nums"
                      style={{ color: 'var(--accent)' }}
                    >
                      {row.weight}
                    </span>
                  </div>
                ))}
              </dl>
            </div>

            <div className="lg:col-span-7">
              <h2 className="ah-serif text-[clamp(2rem,3.8vw,3rem)] leading-[1.06] tracking-[-0.02em]">
                Sequence pipeline
              </h2>

              <ol className="mt-8 divide-y border-y" style={{ borderColor: 'var(--line)' }}>
                {PIPELINE_STEPS.map((item) => (
                  <li
                    key={item.step}
                    className="grid grid-cols-[36px_1fr] gap-4 py-5"
                    style={{ borderColor: 'var(--line)' }}
                  >
                    <span className="ah-mono pt-1 tabular-nums" style={{ color: 'var(--muted)' }}>
                      {item.step}
                    </span>
                    <div>
                      <h3 className="text-[16px] font-medium" style={{ color: 'var(--ink)' }}>
                        {item.title}
                      </h3>
                      <p className="mt-1.5 text-[14.5px] leading-[1.6]" style={{ color: 'var(--muted)' }}>
                        {item.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* Privacy & data provenance */}
        <section id="privacy" className="border-t py-16 sm:py-24" style={{ borderColor: 'var(--line)' }}>
          <div className="ah-wrap grid gap-14 lg:grid-cols-2">
            <div>
              <h2 className="ah-serif text-[clamp(2rem,3.8vw,3rem)] leading-[1.06] tracking-[-0.02em]">
                Privacy posture
              </h2>
              <ul className="mt-8 divide-y border-y text-[15px]" style={{ borderColor: 'var(--line)' }}>
                {[
                  'Discovery requires no account, login, or Spotify credentials.',
                  'Prompts stay in your browser by default; raw prompt logging for 30 days requires explicit opt-in consent.',
                  'Structured diagnostic traces and optional anonymous feedback are keyed only to random run UUIDs and expire after 90 days.',
                  'Zero IP logging, advertising trackers, behavioral profiles, or third-party cookies.',
                  'Optional accounts exist solely for saving playlists to Spotify, with tokens encrypted server-side via AES-256-GCM.',
                ].map((line) => (
                  <li
                    key={line}
                    className="py-4 leading-[1.55]"
                    style={{ borderColor: 'var(--line)', color: 'var(--ink-soft)' }}
                  >
                    {line}
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h2 className="ah-serif text-[clamp(2rem,3.8vw,3rem)] leading-[1.06] tracking-[-0.02em]">
                Limits and provenance
              </h2>
              <dl className="mt-8 divide-y border-y" style={{ borderColor: 'var(--line)' }}>
                {[
                  {
                    term: 'Catalogue',
                    desc: '1,156 enriched Layer B tracks (AcousticBrainz & ListenBrainz CC0 archives plus 12 studio anchors) paired with 2,092 Layer A global recordings.',
                  },
                  {
                    term: 'Browser weights',
                    desc: 'Quantized ONNX weights (~23 MB) download lazily on first submit and cache inside your browser.',
                  },
                  {
                    term: 'Spotify playlists',
                    desc: 'Direct playlist creation uses your connected Spotify account; otherwise tracks open in Spotify search.',
                  },
                  {
                    term: 'Hosting logs',
                    desc: 'Vercel, Neon, and metadata hosts still process standard HTTP transport metadata.',
                  },
                ].map((item) => (
                  <div
                    key={item.term}
                    className="py-4"
                    style={{ borderColor: 'var(--line)' }}
                  >
                    <dt className="text-[15px] font-medium" style={{ color: 'var(--ink)' }}>
                      {item.term}
                    </dt>
                    <dd className="mt-1 text-[14px] leading-[1.6]" style={{ color: 'var(--muted)' }}>
                      {item.desc}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          <div className="ah-wrap mt-14">
            <Link href="/" className="ah-btn-primary">
              Start discovery
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
