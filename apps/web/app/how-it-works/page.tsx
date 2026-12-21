import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { CircumplexPlot } from '@/components/circumplex-plot';

const SCIENCE_PLOT_POINTS = [
  { label: 'Long Blue Light', valence: 0.41, arousal: 0.34, active: true, labelAnchor: 'end' as const, labelDx: -14, labelDy: -6 },
  { label: 'Holocene', valence: 0.46, arousal: 0.39, active: false, labelAnchor: 'start' as const, labelDx: 10, labelDy: -10 },
  { label: 'Mystery of Love', valence: 0.58, arousal: 0.38, active: false, labelAnchor: 'start' as const, labelDx: 10, labelDy: 10 },
  { label: 'Bloom', valence: 0.66, arousal: 0.33, active: false, labelAnchor: 'start' as const, labelDx: 10, labelDy: 24 },
  { label: 'Tension', valence: 0.24, arousal: 0.76, active: false, labelAnchor: 'end' as const, labelDx: -10, labelDy: 4 },
  { label: 'Power', valence: 0.68, arousal: 0.78, active: false, labelAnchor: 'start' as const, labelDx: 10, labelDy: 4 },
];

const RESEARCH_MODELS = [
  {
    citation: 'Russell (1980)',
    title: 'Circumplex Model of Affect',
    body: 'Normalized valence and arousal axes anchor smooth emotional transitions between consecutive tracks.',
  },
  {
    citation: 'Zentner et al. (2008)',
    title: 'Geneva Emotional Music Scale (GEMS-9)',
    body: 'Captures wonder, transcendence, tenderness, nostalgia, peacefulness, power, joyful activation, tension, and sadness.',
  },
  {
    citation: 'Rentfrow et al. (2011)',
    title: 'MUSIC Model',
    body: 'Separates mellow, unpretentious, sophisticated, intense, and contemporary acoustic-style dimensions.',
  },
  {
    citation: 'Saarikallio (2008)',
    title: 'Music Mood Regulation',
    body: 'Drives sequence ordering across four strategies: match, maintain, change, or process a mood.',
  },
];

const SCORING_ROWS = [
  { name: 'Emotional similarity', detail: 'GEMS-9 + valence/arousal cosine vector', weight: '0.35' },
  { name: 'Musical similarity', detail: 'Tempo, acousticness, timbre, and MUSIC-5 profile', weight: '0.30' },
  { name: 'Lyrical similarity', detail: 'Optional theme embedding (renormalized when absent)', weight: '0.20' },
  { name: 'Discovery value', detail: 'Artist diversity spacing and controlled novelty', weight: '0.15' },
];

const PIPELINE_STAGES = [
  { step: '01', title: 'Intent extraction', detail: 'Gemini primary, Groq fallback, optional free-tier OpenRouter. Validated strictly with Zod.', tag: 'LLM' },
  { step: '02', title: 'Track resolution', detail: 'Local catalogue, MusicBrainz recording search (1 req/s throttled), and Spotify search.', tag: 'ID' },
  { step: '03', title: 'Vector retrieval', detail: 'Neon PostgreSQL + pgvector HNSW cosine similarity with metadata filters.', tag: 'SQL' },
  { step: '04', title: 'Ranking & diversity', detail: 'Configurable hybrid weights, negative constraint caps, and artist/version deduplication.', tag: 'MATH' },
  { step: '05', title: 'Journey sequencing', detail: 'Smooths tempo, valence, arousal, and vocal transitions under the chosen regulation mode.', tag: 'ARC' },
  { step: '06', title: 'Link delivery', detail: 'Creates a playlist via Spotify API when Premium is active; otherwise returns search links.', tag: 'LINK' },
];

export default function HowItWorksPage() {
  return (
    <>
      <SiteHeader active="how-it-works" />

      <main id="top">
        {/* Page Header */}
        <section className="py-14 sm:py-20">
          <div className="ah-wrap flex flex-col gap-5">
            <Link
              href="/"
              className="inline-flex w-fit items-center gap-1.5 text-[14px] font-medium no-underline hover:underline"
              style={{ color: 'var(--muted)' }}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to discovery
            </Link>
            <h1 className="max-w-[18ch] text-[clamp(2.2rem,5vw,3.6rem)] font-medium leading-[1.05] tracking-[-0.035em]">
              How Afterhours maps and ranks music.
            </h1>
            <p className="max-w-[60ch] text-[17px] leading-[1.6]" style={{ color: 'var(--muted)' }}>
              LLMs parse natural-language descriptions into structured preferences and negative
              constraints. Deterministic algorithms and precomputed features handle every score,
              filter, and track transition.
            </p>
          </div>
        </section>

        {/* Research Models (Dark editorial band) */}
        <section
          id="science"
          className="py-16 sm:py-24"
          style={{ backgroundColor: 'var(--dark-bg)', color: 'var(--dark-ink)' }}
        >
          <div className="ah-wrap flex flex-col gap-10">
            <div className="max-w-[62ch]">
              <p className="ah-mono mb-2" style={{ color: '#7dd49a' }}>
                Scientific foundation
              </p>
              <h2 className="text-[clamp(1.75rem,3.6vw,2.6rem)] font-medium leading-[1.1] tracking-[-0.03em]">
                Five music psychology models behind each sequence.
              </h2>
              <p className="mt-3 text-[16px] leading-[1.6]" style={{ color: 'var(--dark-muted)' }}>
                Afterhours distinguishes the emotion expressed by music from the emotion experienced
                by the listener, and never uses musical taste to diagnose personality or mental
                health.
              </p>
            </div>

            <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
              <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
                {RESEARCH_MODELS.map((model) => (
                  <article
                    key={model.title}
                    className="flex flex-col gap-2 rounded-2xl border p-5"
                    style={{
                      backgroundColor: 'var(--dark-surface)',
                      borderColor: 'var(--dark-line)',
                    }}
                  >
                    <span className="ah-mono" style={{ color: '#7dd49a' }}>
                      {model.citation}
                    </span>
                    <h3 className="text-[17px] font-medium" style={{ color: 'var(--dark-ink)' }}>
                      {model.title}
                    </h3>
                    <p className="text-[14.5px] leading-[1.55]" style={{ color: 'var(--dark-muted)' }}>
                      {model.body}
                    </p>
                  </article>
                ))}
              </div>

              <div className="flex flex-col gap-3 lg:col-span-5">
                <CircumplexPlot
                  points={SCIENCE_PLOT_POINTS}
                  dark
                  ariaLabel="Circumplex plot showing Long Blue Light and nearby tracks by valence and arousal"
                />
                <p className="text-[13.5px] leading-[1.5]" style={{ color: 'var(--dark-muted)' }}>
                  Barrett et al. (2010) informs nostalgia modeling using release era and familiarity
                  context alongside acoustic warmth.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Deterministic Ranking Pipeline */}
        <section id="engine" className="py-16 sm:py-24">
          <div className="ah-wrap flex flex-col gap-10">
            <div className="max-w-[62ch]">
              <p className="ah-mono mb-2" style={{ color: 'var(--accent)' }}>
                Recommendation engine
              </p>
              <h2 className="text-[clamp(1.75rem,3.6vw,2.6rem)] font-medium leading-[1.1] tracking-[-0.03em]">
                Hybrid scoring, not LLM guesswork.
              </h2>
              <p className="mt-3 text-[16px] leading-[1.6]" style={{ color: 'var(--muted)' }}>
                Every feature row carries its source, confidence, model version, timestamp, and
                human-labeled or machine-predicted status. Weights below are initial configurable
                defaults.
              </p>
            </div>

            <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-5">
                <p className="mb-3 text-[13px] font-medium uppercase tracking-[0.04em]" style={{ color: 'var(--muted)' }}>
                  Initial scoring formula
                </p>
                <div className="divide-y border-y" style={{ borderColor: 'var(--line)' }}>
                  {SCORING_ROWS.map((row) => (
                    <div
                      key={row.name}
                      className="flex items-start justify-between gap-4 py-4"
                      style={{ borderColor: 'var(--line)' }}
                    >
                      <div>
                        <p className="text-[15.5px] font-medium">{row.name}</p>
                        <p className="text-[13.5px]" style={{ color: 'var(--muted)' }}>
                          {row.detail}
                        </p>
                      </div>
                      <span className="ah-mono pt-0.5 font-medium" style={{ color: 'var(--accent)' }}>
                        {row.weight}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div
                className="flex flex-col gap-2.5 rounded-2xl border p-4 sm:p-5 lg:col-span-7"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)' }}
              >
                {PIPELINE_STAGES.map((stage) => (
                  <div
                    key={stage.step}
                    className="grid grid-cols-[36px_1fr_auto] items-center gap-3.5 rounded-xl border px-4 py-3"
                    style={{
                      backgroundColor: 'var(--surface-elevated)',
                      borderColor: 'var(--line)',
                    }}
                  >
                    <span
                      className="ah-mono inline-flex h-8 w-8 items-center justify-center rounded-full text-[12px] font-medium"
                      style={{
                        backgroundColor:
                          stage.step === '01' || stage.step === '04'
                            ? 'var(--accent)'
                            : 'var(--surface)',
                        color:
                          stage.step === '01' || stage.step === '04'
                            ? 'var(--accent-ink)'
                            : 'var(--ink)',
                      }}
                    >
                      {stage.step}
                    </span>
                    <div>
                      <p className="text-[14.5px] font-medium">{stage.title}</p>
                      <p className="text-[13.5px]" style={{ color: 'var(--muted)' }}>
                        {stage.detail}
                      </p>
                    </div>
                    <span className="ah-mono hidden sm:inline" style={{ color: 'var(--muted)' }}>
                      {stage.tag}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Privacy & Honest Limits */}
        <section
          id="privacy"
          className="border-t py-16 sm:py-24"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <div className="ah-wrap flex flex-col gap-10">
            <div className="max-w-[60ch]">
              <p className="ah-mono mb-2" style={{ color: 'var(--accent)' }}>
                Privacy &amp; limits
              </p>
              <h2 className="text-[clamp(1.75rem,3.6vw,2.6rem)] font-medium leading-[1.1] tracking-[-0.03em]">
                Built with minimal data and clear constraints.
              </h2>
            </div>

            <div className="grid gap-10 lg:grid-cols-2">
              <div>
                <p className="mb-3 text-[13px] font-medium uppercase tracking-[0.04em]" style={{ color: 'var(--muted)' }}>
                  Never collected
                </p>
                <div className="divide-y border-y" style={{ borderColor: 'var(--line-strong)' }}>
                  {[
                    'Visitor accounts or registration',
                    'Names, emails, or phone numbers',
                    'Visitor Spotify credentials',
                    'Persistent listening history or profiles',
                    'Advertising trackers or analytics cookies',
                  ].map((item) => (
                    <div
                      key={item}
                      className="flex items-center justify-between py-3.5 text-[15px]"
                      style={{ borderColor: 'var(--line)' }}
                    >
                      <span>{item}</span>
                      <span className="ah-mono" style={{ color: 'var(--muted)' }}>
                        None
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-3 text-[13px] font-medium uppercase tracking-[0.04em]" style={{ color: 'var(--muted)' }}>
                  Operational disclosures
                </p>
                <div className="divide-y border-y" style={{ borderColor: 'var(--line-strong)' }}>
                  {[
                    {
                      title: 'Spotify playlist creation',
                      desc: 'Dev Mode requires a Premium-backed developer account. Without one, verified search links serve as the default fallback.',
                      tag: 'Fallback',
                    },
                    {
                      title: 'AI provider terms',
                      desc: 'Gemini Free Tier may review prompts to improve services. Avoid entering personal or sensitive information.',
                      tag: 'Free tier',
                    },
                    {
                      title: 'Hosting metadata',
                      desc: 'Vercel and external API hosts process standard technical request metadata such as IP logs.',
                      tag: 'Standard',
                    },
                    {
                      title: 'Current build stage',
                      desc: 'Phase 3 AI extraction adapters are wired. Neon/pgvector catalogue ingestion joins in Phase 4.',
                      tag: 'Phase 3',
                    },
                  ].map((item) => (
                    <div
                      key={item.title}
                      className="flex items-start justify-between gap-4 py-3.5"
                      style={{ borderColor: 'var(--line)' }}
                    >
                      <div>
                        <p className="text-[15px] font-medium">{item.title}</p>
                        <p className="text-[13.5px]" style={{ color: 'var(--muted)' }}>
                          {item.desc}
                        </p>
                      </div>
                      <span className="ah-mono shrink-0 pt-0.5" style={{ color: 'var(--muted)' }}>
                        {item.tag}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-2">
              <Link href="/" className="ah-btn-primary">
                Try the discovery composer
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
