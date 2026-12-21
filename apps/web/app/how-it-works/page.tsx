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
    body: 'Valence and arousal coordinates keep transitions between consecutive tracks smooth instead of jarring.',
  },
  {
    citation: 'Zentner et al., 2008',
    title: 'Geneva Emotional Music Scale',
    body: 'Nine musical emotions: wonder, transcendence, tenderness, nostalgia, peacefulness, power, joyful activation, tension, and sadness.',
  },
  {
    citation: 'Rentfrow et al., 2011',
    title: 'MUSIC Model',
    body: 'Separates mellow, unpretentious, sophisticated, intense, and contemporary sonic style independent of genre tags.',
  },
  {
    citation: 'Saarikallio, 2008',
    title: 'Music Mood Regulation',
    body: 'Determines sequence ordering across four strategies: match, maintain, change, or process a mood.',
  },
  {
    citation: 'Barrett et al., 2010',
    title: 'Music-Evoked Nostalgia',
    body: 'Informs nostalgia modeling by pairing acoustic warmth with release-era context rather than equating sadness with melancholy.',
  },
];

const SCORING_WEIGHTS = [
  { name: 'Emotional fit', detail: 'Weighted calibrated distance across valence, arousal, and GEMS-9', weight: '0.40' },
  { name: 'Musical texture', detail: 'Tempo, energy, acousticness, instrumentation, and MUSIC-5 axes', weight: '0.36' },
  { name: 'Genre alignment', detail: 'Applied only when a genre is requested or a reference track resolves', weight: '0.14' },
  { name: 'Discovery spacing', detail: 'Rewards distinct artists and balanced novelty within the target mood', weight: '0.10' },
];

const PIPELINE_STEPS = [
  {
    step: '01',
    title: 'On-device intent parsing',
    detail: 'Quantized Transformers.js (Xenova/all-MiniLM-L6-v2, ~23 MB, Apache-2.0) runs locally via WebGPU or WebAssembly, with a deterministic rule fallback on low-memory or offline devices.',
  },
  {
    step: '02',
    title: 'Reference resolution',
    detail: 'Matches song titles and artists directly against PostgreSQL by database ID, falling back to MusicBrainz recording search (throttled to 1 req/s). Ambiguous ties are never silently guessed.',
  },
  {
    step: '03',
    title: 'Vector retrieval',
    detail: 'Queries 940 precomputed tracks in Neon PostgreSQL using pgvector Euclidean distance and applies only the constraints you explicitly asked for.',
  },
  {
    step: '04',
    title: 'Calibrated ranking and diversity',
    detail: 'Scores candidates with active-dimension L1/L2 weighting so unmentioned moods never skew results, then enforces artist diversity and removes live/remix duplicates.',
  },
  {
    step: '05',
    title: 'Arc sequencing',
    detail: 'Orders tracks around the anchor recording under your chosen regulation mode so tempo, valence, and arousal move coherently from track one to the close.',
  },
  {
    step: '06',
    title: 'Playlist delivery',
    detail: 'Verified Spotify search links work without signing in. Creating playlists directly in your library requires an optional account connected to Spotify inside Account settings.',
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

            <h1 className="ah-serif mt-6 max-w-[16ch] text-[clamp(2.8rem,6vw,4.8rem)] leading-[0.98] tracking-[-0.028em]">
              Liner notes on how music is{' '}
              <em className="italic" style={{ color: 'var(--accent)' }}>
                mapped and sequenced.
              </em>
            </h1>

            <p
              className="mt-6 max-w-[56ch] text-[17px] leading-[1.65]"
              style={{ color: 'var(--ink-soft)' }}
            >
              No hosted LLM runs on our servers. Descriptions stay inside your browser, while
              deterministic algorithms and precomputed feature vectors handle search, scoring, and
              sequencing.
            </p>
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
                Expressed emotion in a recording is treated separately from what a listener feels.
                Musical taste is never used to diagnose personality or mental health.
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
              <p className="mt-2 border-t pt-3 text-[13px] leading-[1.55]" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
                Illustrative valence and arousal positions for acoustic folk tracks alongside
                contrasting tension and power anchors.
              </p>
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
                Weights renormalize automatically when genre or lyrical data is absent. Active
                dimensions carry higher weight than unmentioned traits so no single catalogue cluster
                dominates.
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
                From prompt to sequence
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
                  'Raw text prompts never leave your browser and are never logged or persisted.',
                  'No advertising trackers, behavioral analytics, or third-party cookies.',
                  'Optional accounts (Neon Managed Better Auth) exist solely for connecting Spotify.',
                  'Stored Spotify OAuth tokens are encrypted server-side with AES-256-GCM.',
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
                    desc: '940 active tracks: 928 CC0 AcousticBrainz machine features (with Essentia high/low-level dumps) plus 12 curated dev-seed anchors. Every row tracks source, confidence, and model version.',
                  },
                  {
                    term: 'Browser weights',
                    desc: 'Static quantized model files (~23 MB) download lazily from Hugging Face CDN on first submit and cache inside your browser.',
                  },
                  {
                    term: 'Spotify API',
                    desc: 'Automatic playlist creation requires a Spotify Premium developer app and user authorization. Without it, rows link directly to Spotify search.',
                  },
                  {
                    term: 'Network metadata',
                    desc: 'Vercel, Neon, and metadata hosts process standard HTTP request metadata such as IP logs.',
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
              Open composer
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
