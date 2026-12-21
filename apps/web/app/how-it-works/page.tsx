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

      <main id="top" className="relative">
        <div
          className="pointer-events-none absolute left-1/2 top-0 h-[420px] w-[780px] -translate-x-1/2 rounded-full blur-[120px]"
          style={{ background: 'radial-gradient(circle, rgba(223, 160, 94, 0.16), transparent 70%)' }}
          aria-hidden="true"
        />

        {/* Intro */}
        <section className="relative py-14 sm:py-20">
          <div className="ah-wrap flex flex-col gap-5">
            <Link
              href="/"
              className="inline-flex w-fit items-center gap-1.5 text-[13.5px] font-medium no-underline transition-colors hover:text-[#f4eee4]"
              style={{ color: 'var(--muted)' }}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to composer
            </Link>
            <h1 className="ah-serif max-w-[18ch] text-[clamp(2.5rem,5.6vw,4.3rem)] leading-[1.0] tracking-[-0.025em]">
              How Afterhours <em className="italic" style={{ color: 'var(--accent)' }}>maps and ranks</em> music.
            </h1>
            <p className="max-w-[60ch] text-[16.5px] leading-[1.6]" style={{ color: 'var(--muted)' }}>
              LLMs parse natural-language descriptions into structured preferences and negative
              constraints. Deterministic algorithms and precomputed vectors handle every score,
              filter, and transition.
            </p>
          </div>
        </section>

        {/* Research Models */}
        <section
          id="science"
          className="border-y py-16 sm:py-24"
          style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--line)' }}
        >
          <div className="ah-wrap flex flex-col gap-10">
            <div className="max-w-[62ch]">
              <p className="ah-mono mb-2 uppercase tracking-[0.12em]" style={{ color: 'var(--accent)' }}>
                Side A &middot; Scientific foundation
              </p>
              <h2 className="ah-serif text-[clamp(2rem,4vw,3.1rem)] leading-[1.06] tracking-[-0.02em]">
                Five music psychology models behind each sequence.
              </h2>
              <p className="mt-3 text-[15.5px] leading-[1.6]" style={{ color: 'var(--muted)' }}>
                Afterhours distinguishes the emotion expressed by music from the emotion experienced
                by the listener, and never uses musical taste to diagnose personality or mental
                health.
              </p>
            </div>

            <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
              <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
                {RESEARCH_MODELS.map((model, idx) => (
                  <article
                    key={model.title}
                    className="flex flex-col gap-2 rounded-2xl border p-5"
                    style={{
                      backgroundColor: 'var(--surface)',
                      borderColor: 'var(--line)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="ah-mono" style={{ color: 'var(--accent)' }}>
                        {model.citation}
                      </span>
                      <span className="ah-mono text-[10.5px]" style={{ color: 'var(--muted)' }}>
                        A{idx + 1}
                      </span>
                    </div>
                    <h3 className="text-[16.5px] font-medium" style={{ color: 'var(--ink)' }}>
                      {model.title}
                    </h3>
                    <p className="text-[14.5px] leading-[1.55]" style={{ color: 'var(--muted)' }}>
                      {model.body}
                    </p>
                  </article>
                ))}
              </div>

              <div className="flex flex-col gap-3 lg:col-span-5">
                <CircumplexPlot
                  points={SCIENCE_PLOT_POINTS}
                  ariaLabel="Circumplex plot showing Long Blue Light and nearby tracks by valence and arousal"
                />
                <p className="text-[13px] leading-[1.5]" style={{ color: 'var(--muted)' }}>
                  Barrett et al. (2010) informs nostalgia modeling using release era and familiarity
                  context alongside acoustic warmth.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Hybrid Ranking Pipeline */}
        <section id="engine" className="py-16 sm:py-24">
          <div className="ah-wrap flex flex-col gap-10">
            <div className="max-w-[62ch]">
              <p className="ah-mono mb-2 uppercase tracking-[0.12em]" style={{ color: 'var(--accent)' }}>
                Side B &middot; Recommendation engine
              </p>
              <h2 className="ah-serif text-[clamp(2rem,4vw,3.1rem)] leading-[1.06] tracking-[-0.02em]">
                Hybrid scoring, not LLM guesswork.
              </h2>
              <p className="mt-3 text-[15.5px] leading-[1.6]" style={{ color: 'var(--muted)' }}>
                Every feature row carries its source, confidence, model version, timestamp, and
                human-labeled or machine-predicted status. Weights below are configurable defaults.
              </p>
            </div>

            <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-5">
                <p
                  className="ah-mono mb-3 text-[11px] uppercase tracking-[0.12em]"
                  style={{ color: 'var(--muted)' }}
                >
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
                        <p className="text-[15.5px] font-medium" style={{ color: 'var(--ink)' }}>
                          {row.name}
                        </p>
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
                className="relative flex flex-col gap-2.5 rounded-2xl border p-4 sm:p-5 lg:col-span-7"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--line)' }}
              >
                {/* Vertical hairline groove spine tying stages B1 -> B6 */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-10 left-[35px] top-10 hidden w-px sm:left-[39px] sm:block"
                  style={{ backgroundColor: 'var(--line-strong)' }}
                />
                {PIPELINE_STAGES.map((stage, idx) => (
                  <div
                    key={stage.step}
                    className="relative z-10 grid grid-cols-[36px_1fr_auto] items-center gap-3.5 rounded-xl border px-4 py-3"
                    style={{
                      backgroundColor: 'var(--surface)',
                      borderColor: 'var(--line)',
                    }}
                  >
                    <span
                      className="ah-mono inline-flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-medium"
                      style={{
                        backgroundColor:
                          stage.step === '01' || stage.step === '04'
                            ? 'var(--accent)'
                            : 'var(--bg-elevated)',
                        color:
                          stage.step === '01' || stage.step === '04'
                            ? 'var(--accent-ink)'
                            : 'var(--ink)',
                        border:
                          stage.step === '01' || stage.step === '04'
                            ? '1px solid transparent'
                            : '1px solid var(--line-strong)',
                      }}
                    >
                      B{idx + 1}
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

        {/* Privacy & Disclosures */}
        <section
          id="privacy"
          className="border-t py-16 sm:py-24"
          style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--line)' }}
        >
          <div className="ah-wrap flex flex-col gap-10">
            <div className="max-w-[60ch]">
              <p className="ah-mono mb-2 uppercase tracking-[0.12em]" style={{ color: 'var(--accent)' }}>
                Privacy &amp; limits
              </p>
              <h2 className="ah-serif text-[clamp(2rem,4vw,3.1rem)] leading-[1.06] tracking-[-0.02em]">
                Minimal data, explicit constraints.
              </h2>
            </div>

            <div className="grid gap-10 lg:grid-cols-2">
              <div>
                <p
                  className="ah-mono mb-3 text-[11px] uppercase tracking-[0.12em]"
                  style={{ color: 'var(--muted)' }}
                >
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
                <p
                  className="ah-mono mb-3 text-[11px] uppercase tracking-[0.12em]"
                  style={{ color: 'var(--muted)' }}
                >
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
                      title: 'Catalogue status',
                      desc: 'Live Neon pgvector runs against 12 dev-seed tracks until the full licensed catalogue import.',
                      tag: 'Phase 6',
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
                Return to composer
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
