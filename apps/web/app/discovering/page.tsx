'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import type { DiscoveryRequestDraft } from '@afterhours/shared';
import { analyseWithDiagnosticsInBrowser } from '@/lib/browser-ai/factory';
import type { ModelLoadProgress } from '@/lib/browser-ai/provider';
import { toPreferenceProfile } from '@/lib/browser-ai/schemas';
import {
  EPHEMERAL_EXTRACTION_KEY,
  EPHEMERAL_SESSION_KEY,
} from '@/lib/preview-catalogue';
import { SiteHeader } from '@/components/site-header';

const STAGES = [
  {
    headline: 'Listening to the mood you described',
    detail: 'Understanding emotional color, tempo cues, and contrasts inside your browser.',
  },
  {
    headline: 'Tracing matching recordings',
    detail: 'Comparing acoustic texture, valence, arousal, and melodic pacing across the archive.',
  },
  {
    headline: 'Arranging your sequence',
    detail: 'Smoothing track-to-track transitions and spacing artists cleanly.',
  },
] as const;

export default function DiscoveringPage() {
  const router = useRouter();
  const [stageIndex, setStageIndex] = useState(0);
  const [downloadPct, setDownloadPct] = useState<number | null>(null);
  const [promptEcho, setPromptEcho] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      let draft: DiscoveryRequestDraft | null = null;
      try {
        const raw = window.sessionStorage.getItem(EPHEMERAL_SESSION_KEY);
        if (raw) draft = JSON.parse(raw) as DiscoveryRequestDraft;
      } catch {
        draft = null;
      }

      if (!draft?.prompt?.trim()) {
        router.replace('/');
        return;
      }

      setPromptEcho(draft.prompt.trim());
      const startedAt = Date.now();

      try {
        setStageIndex(0);
        const { preferences, diagnostic } = await analyseWithDiagnosticsInBrowser(draft.prompt.trim(), {
          onProgress: (p: ModelLoadProgress) => {
            if (!cancelled && p.status === 'downloading' && p.progress < 100) {
              setDownloadPct(p.progress);
            } else if (!cancelled && p.status === 'ready') {
              setDownloadPct(null);
            }
          },
        });
        if (cancelled) return;

        setDownloadPct(null);
        setStageIndex(1);

        const consented = Boolean(draft.promptStorageConsent);
        const safeDiagnostic = consented
          ? diagnostic
          : {
              ...diagnostic,
              parsed_clauses: {
                has_reference_song: diagnostic.parsed_clauses.has_reference_song,
                has_negation: diagnostic.parsed_clauses.has_negation,
                positive_token_count: diagnostic.parsed_clauses.positive_token_count,
                negative_token_count: diagnostic.parsed_clauses.negative_token_count,
              },
            };

        const profile = toPreferenceProfile(preferences);
        const res = await fetch('/api/discover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: consented ? draft.prompt.trim() : undefined,
            promptStorageConsent: consented,
            moodTags: draft.moodTags,
            regulationMode: draft.regulationMode,
            constraints: draft.constraints,
            profile,
            diagnostic: safeDiagnostic,
            engineUsed: preferences.engine_used,
            modelId: preferences.model_id,
          }),
        });

        const payload = (await res.json()) as { error?: string };
        if (cancelled) return;

        if (!res.ok) {
          setError(payload.error ?? 'Could not build your sequence right now.');
          return;
        }

        try {
          window.sessionStorage.setItem(EPHEMERAL_EXTRACTION_KEY, JSON.stringify(payload));
        } catch {
          // noop
        }

        setStageIndex(2);

        // Give the transition animation a calm ~1.5s minimum beat before revealing results.
        const elapsed = Date.now() - startedAt;
        const remaining = Math.max(420, 1500 - elapsed);
        window.setTimeout(() => {
          if (!cancelled) router.replace('/results');
        }, remaining);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Something interrupted building the sequence.'
          );
        }
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const current = STAGES[stageIndex];

  return (
    <>
      <SiteHeader />
      <main className="relative flex min-h-[calc(100vh-65px)] items-center justify-center overflow-hidden py-14">
        <div className="ah-wrap-narrow flex flex-col items-center text-center">
          {/* Animated turntable & harmonic groove resonance stage */}
          <div className="relative mb-10 flex h-56 w-56 items-center justify-center sm:h-64 sm:w-64" aria-hidden="true">
            <span
              className="ah-ripple-ring absolute inset-0 rounded-full border"
              style={{ borderColor: 'rgba(127, 184, 150, 0.28)' }}
            />
            <span
              className="ah-ripple-ring--delay absolute inset-0 rounded-full border"
              style={{ borderColor: 'rgba(127, 184, 150, 0.2)' }}
            />

            <svg viewBox="0 0 240 240" className="h-full w-full">
              <defs>
                <radialGradient id="disc-loading" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#191e1a" />
                  <stop offset="72%" stopColor="#0f1210" />
                  <stop offset="100%" stopColor="#090a09" />
                </radialGradient>
              </defs>

              <g className="ah-vinyl-spin ah-vinyl-spin--active" style={{ transformOrigin: '120px 120px' }}>
                <circle
                  cx="120"
                  cy="120"
                  r="102"
                  fill="url(#disc-loading)"
                  stroke="rgba(238, 240, 236, 0.16)"
                  strokeWidth="1"
                />
                {[88, 76, 64, 52].map((r, i) => (
                  <circle
                    key={r}
                    cx="120"
                    cy="120"
                    r={r}
                    fill="none"
                    stroke={i % 2 === 0 ? 'rgba(238, 240, 236, 0.1)' : 'rgba(127, 184, 150, 0.18)'}
                    strokeWidth="0.9"
                    strokeDasharray={i === 1 ? '44 18' : i === 3 ? '28 14' : 'none'}
                  />
                ))}
                <circle
                  cx="120"
                  cy="120"
                  r="30"
                  fill="#121613"
                  stroke="rgba(127, 184, 150, 0.45)"
                  strokeWidth="1"
                />
                <circle cx="120" cy="120" r="5" fill="#7fb896" />
              </g>

              {/* Sweeping tonearm */}
              <g
                style={{
                  transformOrigin: '198px 42px',
                  transform: `rotate(${stageIndex === 0 ? 12 : stageIndex === 1 ? 18 : 23}deg)`,
                  transition: 'transform 700ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                <circle
                  cx="198"
                  cy="42"
                  r="9"
                  fill="#181c19"
                  stroke="rgba(127, 184, 150, 0.4)"
                  strokeWidth="1"
                />
                <line
                  x1="198"
                  y1="42"
                  x2="152"
                  y2="136"
                  stroke="rgba(238, 240, 236, 0.48)"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <rect x="145" y="132" width="11" height="16" rx="2" fill="#7fb896" />
              </g>
            </svg>
          </div>

          {error ? (
            <div className="flex max-w-[44ch] flex-col items-center gap-4">
              <h1 className="ah-serif text-[clamp(2rem,4.5vw,3rem)] leading-[1.06]">
                Could not finish sequence
              </h1>
              <p role="alert" className="text-[14.5px]" style={{ color: '#f28b82' }}>
                {error}
              </p>
              <Link href="/" className="ah-btn-secondary no-underline">
                <ArrowLeft className="h-4 w-4" />
                Back to composer
              </Link>
            </div>
          ) : (
            <div className="flex max-w-[48ch] flex-col items-center gap-4" role="status" aria-live="polite">
              <div className="ah-eq" style={{ ['--eq-speed' as string]: '1.2s' }} aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </div>

              <h1 className="ah-serif text-[clamp(2.1rem,4.8vw,3.3rem)] leading-[1.04] tracking-[-0.02em]">
                {current.headline}
              </h1>

              <p className="text-[15px] leading-[1.6]" style={{ color: 'var(--muted)' }}>
                {current.detail}
              </p>

              {downloadPct !== null ? (
                <div className="mt-2 w-full max-w-[280px]">
                  <div
                    className="h-[2px] w-full overflow-hidden"
                    style={{ backgroundColor: 'rgba(238, 240, 236, 0.12)' }}
                  >
                    <div
                      className="h-full transition-[width] duration-200"
                      style={{ width: `${downloadPct}%`, backgroundColor: 'var(--accent)' }}
                    />
                  </div>
                  <p className="mt-2 text-[12px]" style={{ color: 'var(--muted)' }}>
                    Caching first-time studio model in your browser ({downloadPct}%)
                  </p>
                </div>
              ) : null}

              {promptEcho ? (
                <p
                  className="mt-3 line-clamp-2 max-w-[46ch] border-t pt-4 text-[13.5px] italic"
                  style={{ borderColor: 'var(--line)', color: 'var(--ink-soft)' }}
                >
                  &ldquo;{promptEcho}&rdquo;
                </p>
              ) : null}

              <Link
                href="/"
                className="mt-4 inline-flex items-center gap-1.5 text-[13px] no-underline transition-colors hover:text-[#eef0ec]"
                style={{ color: 'var(--muted)' }}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Change description
              </Link>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
