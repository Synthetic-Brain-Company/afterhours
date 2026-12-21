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
import { EmotionalArcRibbon } from '@/components/emotional-arc-ribbon';
import { SleeveArt } from '@/components/sleeve-art';

const FALLBACK_DRAFT: DiscoveryRequestDraft = {
  prompt: EXAMPLE_PROMPTS[0].prompt,
  moodTags: [...EXAMPLE_PROMPTS[0].moodTags],
  regulationMode: EXAMPLE_PROMPTS[0].regulationMode,
  constraints: { ...EXAMPLE_PROMPTS[0].constraints },
};

export function ResultsView() {
  const [draft, setDraft] = useState<DiscoveryRequestDraft>(FALLBACK_DRAFT);
  const [extraction, setExtraction] = useState<SessionExtractionPayload | null>(null);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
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
          (parsedExtraction.mode === 'in_browser' || parsedExtraction.mode === 'preview')
        ) {
          setExtraction(parsedExtraction);
        }
      }
    } catch {
      // Ignore storage access issues; display default preview safely.
    }
  }, []);

  const liveRec = extraction?.recommendations ?? null;
  const result = useMemo(() => buildPreviewResult(draft, extraction), [draft, extraction]);

  const activeTracks = liveRec
    ? liveRec.tracks.map((t) => ({
        id: t.id,
        position: t.position,
        title: t.title,
        artist: t.artist,
        album: t.album,
        releaseYear: t.releaseYear ?? 0,
        durationLabel: t.durationLabel,
        tempoBpm: t.tempoBpm,
        valence: t.valence,
        arousal: t.arousal,
        nostalgia: t.nostalgia,
        sadness: t.sadness,
        acousticness: t.acousticness,
        matchReason: t.matchReason,
        transitionNote: t.transitionNote,
        spotifySearchUrl: t.spotifySearchUrl,
        score: t.score as number | null,
      }))
    : result.tracks.map((t) => ({
        id: t.id,
        position: t.position,
        title: t.title,
        artist: t.artist,
        album: t.album,
        releaseYear: t.releaseYear,
        durationLabel: t.durationLabel,
        tempoBpm: t.tempoBpm,
        valence: t.valence,
        arousal: t.arousal,
        nostalgia: t.nostalgia,
        sadness: t.sadness,
        acousticness: t.acousticness,
        matchReason: t.matchReason,
        transitionNote: t.transitionNote,
        spotifySearchUrl: t.spotifySearchUrl,
        score: null as number | null,
      }));

  const activeEmotions = liveRec ? liveRec.targetEmotions : result.targetEmotions;
  const activeConstraints = liveRec ? liveRec.constraintsActive : result.constraintsActive;
  const activeTitle = liveRec?.referenceTrack?.title ?? result.referenceTrack.title;
  const activeSubtitle = liveRec?.referenceTrack?.artist
    ? `${liveRec.referenceTrack.artist} — Matched via Neon pgvector (${liveRec.algorithmVersion}).`
    : `${result.referenceTrack.artist} — ${result.referenceTrack.note}`;

  const handleCopyList = async () => {
    const lines = activeTracks.map(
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

  const plotPoints = activeTracks.map((track, i) => ({
    label: `${i + 1}`,
    detail: `${String(track.position).padStart(2, '0')} · ${track.title} — ${track.artist}`,
    valence: track.valence,
    arousal: track.arousal,
    active:
      activeTrackId === track.id ||
      (activeTrackId === null && (i === 0 || i === activeTracks.length - 1)),
  }));

  const handleSelectTrackFromArc = (trackId: string) => {
    setActiveTrackId(trackId);
    const el = document.getElementById(`track-${trackId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <main id="top" className="relative py-10 sm:py-14">
      <div
        className="pointer-events-none absolute left-1/2 top-0 h-[380px] w-[720px] -translate-x-1/2 rounded-full blur-[120px]"
        style={{ background: 'radial-gradient(circle, rgba(127, 184, 150, 0.12), transparent 72%)' }}
        aria-hidden="true"
      />

      <div className="ah-wrap relative flex flex-col gap-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[13.5px] font-medium no-underline transition-colors hover:text-[#eef0ec]"
            style={{ color: 'var(--muted)' }}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            New prompt
          </Link>

          <div className="flex flex-wrap gap-2">
            <button type="button" className="ah-btn-secondary" onClick={handleCopyList}>
              {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
              {copied ? 'Copied' : 'Copy list'}
            </button>
            <button type="button" className="ah-btn-secondary" onClick={handleClearSession}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {cleared ? 'Cleared' : 'Clear session'}
            </button>
          </div>
        </div>

        <header className="grid gap-6 lg:grid-cols-12 lg:items-start">
          <div className="flex flex-col gap-2 lg:col-span-7">
            <h1 className="ah-serif text-[clamp(2.4rem,5.2vw,4rem)] leading-[1.02] tracking-[-0.025em]">
              {activeTitle}
            </h1>
            <p className="max-w-[58ch] text-[15.5px] leading-[1.55]" style={{ color: 'var(--muted)' }}>
              {activeSubtitle}
            </p>
            {liveRec ? (
              <p className="ah-mono mt-1" style={{ color: 'var(--accent)' }}>
                Neon pgvector &middot; {liveRec.algorithmVersion}
                {extraction?.mode === 'in_browser' && extraction.provider
                  ? ` · ${extraction.provider}`
                  : ''}
              </p>
            ) : null}
          </div>

          <div
            className="flex gap-3 rounded-2xl border p-4 text-[13.5px] leading-[1.5] lg:col-span-5"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--line)',
              color: 'var(--ink-soft)',
            }}
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <div>
              <strong style={{ color: 'var(--ink)' }}>Playlist creation unavailable.</strong>{' '}
              {result.spotifyMessage}{' '}
              <Link
                href="/account"
                className="font-medium no-underline hover:underline"
                style={{ color: 'var(--accent)' }}
              >
                Connect Spotify in Account
              </Link>
              .
            </div>
          </div>
        </header>

        <section className="grid gap-6 lg:grid-cols-12" aria-label="Emotional profile summary">
          <div
            className="flex flex-col gap-5 rounded-2xl border p-6 lg:col-span-7"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--line)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[17px] font-medium">Emotion target</h2>
              <span className="ah-mono" style={{ color: 'var(--muted)' }}>
                Val {result.circumplex.valence} &middot; Aro {result.circumplex.arousal}
              </span>
            </div>

            <div className="flex flex-col gap-3">
              {activeEmotions.map((item) => (
                <div
                  key={item.key}
                  className="grid grid-cols-[100px_1fr_42px] items-center gap-3 text-[13.5px]"
                >
                  <span style={{ color: 'var(--ink-soft)' }}>{item.label}</span>
                  <div
                    className="h-1.5 overflow-hidden rounded-full"
                    style={{ backgroundColor: 'rgba(238, 240, 236, 0.08)' }}
                    aria-hidden="true"
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.round(item.value * 100)}%`,
                        backgroundColor: item.key === 'sadness' ? '#687069' : 'var(--accent)',
                      }}
                    />
                  </div>
                  <span className="ah-mono text-right" style={{ color: 'var(--ink-soft)' }}>
                    {item.value.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>

            <div className="border-t pt-4" style={{ borderColor: 'var(--line)' }}>
              <p className="mb-2.5 text-[13px] font-medium" style={{ color: 'var(--muted)' }}>
                Mood direction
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
                      className="cursor-pointer rounded-xl border px-3 py-2 text-[13px] font-medium transition-colors"
                      style={{
                        borderColor: active ? 'var(--accent)' : 'var(--line)',
                        backgroundColor: active
                          ? 'var(--accent-soft)'
                          : 'rgba(238, 240, 236, 0.03)',
                        color: 'var(--ink)',
                      }}
                    >
                      {REGULATION_MODE_META[mode].label}
                    </button>
                  );
                })}
              </div>
              <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-[13.5px]" style={{ color: 'var(--ink-soft)' }}>
                <input
                  type="checkbox"
                  checked={draft.constraints.avoidExcessiveSadness}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      constraints: { ...prev.constraints, avoidExcessiveSadness: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 accent-[#7fb896]"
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
            <p className="text-[12.5px]" style={{ color: 'var(--muted)' }}>
              Valence and arousal coordinates.
            </p>
          </div>
        </section>

        <section className="flex flex-col gap-5" aria-labelledby="sequence-h">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="sequence-h" className="ah-serif text-[clamp(1.75rem,3vw,2.4rem)] leading-tight">
              Listening sequence <span style={{ color: 'var(--muted)' }}>({activeTracks.length})</span>
            </h2>
            <p className="ah-mono" style={{ color: 'var(--muted)' }}>
              {activeConstraints.join(' · ')}
              {liveRec
                ? ` · Coherence ${liveRec.metrics.coherenceScore.toFixed(2)} · Diversity ${Math.round(liveRec.metrics.artistDiversityRatio * 100)}%`
                : ''}
            </p>
          </div>

          <EmotionalArcRibbon
            tracks={activeTracks}
            activeTrackId={activeTrackId}
            onSelectTrack={handleSelectTrackFromArc}
          />

          <div className="divide-y border-y" style={{ borderColor: 'var(--line)' }}>
            {activeTracks.map((track) => {
              const isSelected = activeTrackId === track.id;
              return (
                <article
                  id={`track-${track.id}`}
                  key={track.id}
                  onClick={() => setActiveTrackId(isSelected ? null : track.id)}
                  className={`ah-track-row grid cursor-pointer grid-cols-[64px_1fr] items-start gap-5 rounded-lg px-2 py-5 sm:grid-cols-[72px_1fr_auto] sm:px-3 ${
                    isSelected ? 'ah-track-row--active' : ''
                  }`}
                  style={{ borderColor: 'var(--line)' }}
                >
                  <SleeveArt
                    position={track.position}
                    valence={track.valence}
                    arousal={track.arousal}
                    acousticness={track.acousticness}
                    tempoBpm={track.tempoBpm}
                  />

                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <h3 className="text-[17px] font-medium" style={{ color: 'var(--ink)' }}>
                        {track.title}
                      </h3>
                      <span className="text-[15px]" style={{ color: 'var(--ink-soft)' }}>
                        {track.artist}
                      </span>
                      <span className="ah-mono" style={{ color: 'var(--muted)' }}>
                        {track.album}
                        {track.releaseYear ? ` · ${track.releaseYear}` : ''} &middot;{' '}
                        {track.durationLabel}
                      </span>
                    </div>
                    <p className="text-[14px]" style={{ color: 'var(--ink-soft)' }}>
                      {track.matchReason}
                    </p>
                    <p className="text-[13px]" style={{ color: 'var(--muted)' }}>
                      {track.transitionNote}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {track.score !== null ? (
                        <span className="ah-meta-pill ah-meta-pill--accent">
                          Match {track.score.toFixed(2)}
                        </span>
                      ) : null}
                      <span className="ah-meta-pill">{track.tempoBpm} BPM</span>
                      <span className="ah-meta-pill">Val {track.valence.toFixed(2)}</span>
                      <span className="ah-meta-pill">Aro {track.arousal.toFixed(2)}</span>
                      <span className="ah-meta-pill">Nos {track.nostalgia.toFixed(2)}</span>
                      <span className="ah-meta-pill">Sad {track.sadness.toFixed(2)}</span>
                      <span className="ah-meta-pill">Acoust {track.acousticness.toFixed(2)}</span>
                    </div>
                  </div>

                  <div
                    className="col-span-2 sm:col-span-1 sm:self-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <a
                      className="ah-btn-secondary w-full sm:w-auto"
                      href={track.spotifySearchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Spotify
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
