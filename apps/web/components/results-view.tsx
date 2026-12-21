'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, Copy, ExternalLink, Info, Trash2 } from 'lucide-react';
import type { DiscoveryRequestDraft, MoodRegulationMode } from '@afterhours/shared';
import {
  EPHEMERAL_EXTRACTION_KEY,
  EPHEMERAL_SESSION_KEY,
  EXAMPLE_PROMPTS,
  REGULATION_MODE_META,
  buildPreviewResult,
  type SessionExtractionPayload,
} from '@/lib/preview-catalogue';
import { CircumplexPlot } from '@/components/circumplex-plot';

const FALLBACK_DRAFT: DiscoveryRequestDraft = {
  prompt: EXAMPLE_PROMPTS[0].prompt,
  moodTags: [...EXAMPLE_PROMPTS[0].moodTags],
  regulationMode: EXAMPLE_PROMPTS[0].regulationMode,
  constraints: { ...EXAMPLE_PROMPTS[0].constraints },
};

export function ResultsView() {
  const [draft, setDraft] = useState<DiscoveryRequestDraft>(FALLBACK_DRAFT);
  const [extraction, setExtraction] = useState<SessionExtractionPayload | null>(null);
  const [copied, setCopied] = useState(false);
  const [cleared, setCleared] = useState(false);

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(EPHEMERAL_SESSION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as DiscoveryRequestDraft;
        if (parsed && typeof parsed.prompt === 'string') {
          setDraft(parsed);
        }
      }
      const savedExtraction = window.sessionStorage.getItem(EPHEMERAL_EXTRACTION_KEY);
      if (savedExtraction) {
        const parsedExtraction = JSON.parse(savedExtraction) as SessionExtractionPayload;
        if (
          parsedExtraction &&
          (parsedExtraction.mode === 'live_ai' || parsedExtraction.mode === 'preview')
        ) {
          setExtraction(parsedExtraction);
        }
      }
    } catch {
      // Ignore storage access issues; display default preview safely.
    }
  }, []);

  const result = useMemo(() => buildPreviewResult(draft, extraction), [draft, extraction]);

  const handleCopyList = async () => {
    const lines = result.tracks.map(
      (t) => `${t.position}. ${t.title} — ${t.artist} (${t.tempoBpm} BPM)`
    );
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleClearSession = () => {
    try {
      window.sessionStorage.removeItem(EPHEMERAL_SESSION_KEY);
      window.sessionStorage.removeItem(EPHEMERAL_EXTRACTION_KEY);
    } catch {
      // noop
    }
    setDraft(FALLBACK_DRAFT);
    setExtraction(null);
    setCleared(true);
    window.setTimeout(() => setCleared(false), 2000);
  };

  const plotPoints = result.tracks.map((track, i) => ({
    label: `${i + 1}`,
    valence: track.valence,
    arousal: track.arousal,
    active: i === 0 || i === result.tracks.length - 1,
  }));

  return (
    <main id="top" className="py-10 sm:py-14">
      <div className="ah-wrap flex flex-col gap-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[14px] font-medium no-underline hover:underline"
            style={{ color: 'var(--muted)' }}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            New prompt
          </Link>

          <div className="flex flex-wrap gap-2">
            <button type="button" className="ah-btn-secondary" onClick={handleCopyList}>
              {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              {copied ? 'Copied' : 'Copy list'}
            </button>
            <button type="button" className="ah-btn-secondary" onClick={handleClearSession}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {cleared ? 'Cleared' : 'Clear session'}
            </button>
          </div>
        </div>

        <header className="grid gap-6 lg:grid-cols-12 lg:items-start">
          <div className="flex flex-col gap-2.5 lg:col-span-7">
            <p className="ah-mono" style={{ color: 'var(--accent)' }}>
              {extraction?.mode === 'live_ai'
                ? `Live extraction via ${extraction.provider}${extraction.fallbackTriggered ? ' (fallback)' : ''}`
                : 'Preview sequence · Ephemeral session'}
            </p>
            <h1 className="text-[clamp(2rem,4.5vw,3.3rem)] font-medium leading-[1.06] tracking-[-0.035em]">
              {result.referenceTrack.title}
            </h1>
            <p className="max-w-[58ch] text-[16.5px] leading-[1.55]" style={{ color: 'var(--muted)' }}>
              {result.referenceTrack.artist} &mdash; {result.referenceTrack.note}
            </p>
          </div>

          <div
            className="flex gap-3 rounded-2xl border p-4 text-[14px] leading-[1.5] lg:col-span-5"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--line)',
            }}
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <div>
              <strong>Playlist creation unavailable.</strong> {result.spotifyMessage}
            </div>
          </div>
        </header>

        <section className="grid gap-6 lg:grid-cols-12" aria-label="Emotional profile summary">
          <div
            className="flex flex-col gap-5 rounded-2xl border p-6 lg:col-span-7"
            style={{
              backgroundColor: 'var(--surface-elevated)',
              borderColor: 'var(--line)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[18px] font-medium">Emotion target</h2>
              <span className="ah-mono" style={{ color: 'var(--muted)' }}>
                Val {result.circumplex.valence} &middot; Aro {result.circumplex.arousal}
              </span>
            </div>

            <div className="flex flex-col gap-3">
              {result.targetEmotions.map((item) => (
                <div
                  key={item.key}
                  className="grid grid-cols-[100px_1fr_42px] items-center gap-3 text-[14px]"
                >
                  <span>{item.label}</span>
                  <div
                    className="h-1.5 overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--surface)' }}
                    aria-hidden="true"
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.round(item.value * 100)}%`,
                        backgroundColor: item.key === 'sadness' ? 'var(--muted)' : 'var(--accent)',
                      }}
                    />
                  </div>
                  <span className="ah-mono text-right">{item.value.toFixed(2)}</span>
                </div>
              ))}
            </div>

            <div className="border-t pt-4" style={{ borderColor: 'var(--line)' }}>
              <p className="mb-2.5 text-[12px] font-medium uppercase tracking-[0.04em]" style={{ color: 'var(--muted)' }}>
                Reorder by mood direction
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(Object.keys(REGULATION_MODE_META) as MoodRegulationMode[]).map((mode) => {
                  const active = draft.regulationMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setDraft((prev) => ({ ...prev, regulationMode: mode }))}
                      className="cursor-pointer rounded-xl border px-3 py-2 text-[13.5px] font-medium transition-colors"
                      style={{
                        borderColor: active ? 'var(--accent)' : 'var(--line)',
                        backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg)',
                        color: 'var(--ink)',
                      }}
                    >
                      {REGULATION_MODE_META[mode].label}
                    </button>
                  );
                })}
              </div>
              <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-[14px]">
                <input
                  type="checkbox"
                  checked={draft.constraints.avoidExcessiveSadness}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      constraints: { ...prev.constraints, avoidExcessiveSadness: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 accent-[#1f6b3a]"
                />
                <span>Cap sadness at 0.50</span>
              </label>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 lg:col-span-5">
            <CircumplexPlot
              points={plotPoints}
              ariaLabel="Sequenced tracks plotted by valence and arousal"
            />
            <p className="text-[13px]" style={{ color: 'var(--muted)' }}>
              Track order across valence and arousal. Opening and closing tracks are highlighted.
            </p>
          </div>
        </section>

        <section aria-labelledby="sequence-h">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="sequence-h" className="text-[24px] font-medium tracking-[-0.025em]">
              Sequenced tracks ({result.tracks.length})
            </h2>
            <p className="text-[13.5px]" style={{ color: 'var(--muted)' }}>
              {result.constraintsActive.join(' · ')}
            </p>
          </div>

          <div className="divide-y border-y" style={{ borderColor: 'var(--line)' }}>
            {result.tracks.map((track) => (
              <article
                key={track.id}
                className="grid grid-cols-[40px_1fr] items-start gap-4 py-5 sm:grid-cols-[40px_1fr_auto]"
                style={{ borderColor: 'var(--line)' }}
              >
                <span
                  className="ah-mono inline-flex h-10 w-10 items-center justify-center rounded-xl border font-medium"
                  style={{
                    borderColor: 'var(--line)',
                    backgroundColor: 'var(--surface)',
                    color: 'var(--ink)',
                  }}
                  aria-hidden="true"
                >
                  {String(track.position).padStart(2, '0')}
                </span>

                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <h3 className="text-[17px] font-medium">{track.title}</h3>
                    <span className="text-[15px]" style={{ color: 'var(--muted)' }}>
                      {track.artist}
                    </span>
                    <span className="ah-mono" style={{ color: 'var(--muted)' }}>
                      {track.album} &middot; {track.releaseYear} &middot; {track.durationLabel}
                    </span>
                  </div>
                  <p className="text-[14.5px]">{track.matchReason}</p>
                  <p className="text-[13.5px]" style={{ color: 'var(--muted)' }}>
                    {track.transitionNote}
                  </p>
                  <div className="ah-mono mt-1 flex flex-wrap gap-x-3.5 gap-y-1" style={{ color: 'var(--muted)' }}>
                    <span>{track.tempoBpm} BPM</span>
                    <span>Val {track.valence.toFixed(2)}</span>
                    <span>Aro {track.arousal.toFixed(2)}</span>
                    <span>Nos {track.nostalgia.toFixed(2)}</span>
                    <span>Sad {track.sadness.toFixed(2)}</span>
                    <span>Acoust {track.acousticness.toFixed(2)}</span>
                  </div>
                </div>

                <div className="col-span-2 sm:col-span-1">
                  <a
                    className="ah-btn-secondary w-full sm:w-auto"
                    href={track.spotifySearchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Search on Spotify
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
