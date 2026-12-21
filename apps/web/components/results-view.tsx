'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, ChevronDown, Copy, ExternalLink, Loader2, Music2, Trash2, X } from 'lucide-react';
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

function friendlySourceLabel(license: string): string {
  if (license === 'cc0-metadata-acousticbrainz') return 'AcousticBrainz archive';
  if (license === 'dev-seed') return 'Curated studio reference';
  if (license === 'sample') return 'Sample preview';
  return license;
}

export function ResultsView() {
  const [draft, setDraft] = useState<DiscoveryRequestDraft>(FALLBACK_DRAFT);
  const [extraction, setExtraction] = useState<SessionExtractionPayload | null>(null);
  const [removedIds, setRemovedIds] = useState<Set<string>>(new Set());
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [explanations, setExplanations] = useState<Record<string, { text: string; loading: boolean }>>({});
  const inFlightNotesRef = useRef<Set<string>>(new Set());
  const explanationsRef = useRef<Record<string, { text: string; loading: boolean }>>({});
  explanationsRef.current = explanations;
  const [resequencing, setResequencing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [cleared, setCleared] = useState(false);

  // Connected Spotify status & direct playlist export state
  const [spotifyConnected, setSpotifyConnected] = useState(false);
  const [spotifyAccountName, setSpotifyAccountName] = useState<string | null>(null);
  const [playlistPublic, setPlaylistPublic] = useState(false);
  const [savingPlaylist, setSavingPlaylist] = useState(false);
  const [savedPlaylistUrl, setSavedPlaylistUrl] = useState<string | null>(null);
  const [playlistError, setPlaylistError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(EPHEMERAL_SESSION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<DiscoveryRequestDraft> | null;
        if (parsed && typeof parsed.prompt === 'string') {
          const validMode =
            parsed.regulationMode && parsed.regulationMode in REGULATION_MODE_META
              ? parsed.regulationMode
              : FALLBACK_DRAFT.regulationMode;
          setDraft({
            prompt: parsed.prompt,
            moodTags: Array.isArray(parsed.moodTags) ? parsed.moodTags : [],
            regulationMode: validMode,
            constraints: {
              avoidExcessiveSadness: Boolean(parsed.constraints?.avoidExcessiveSadness),
              avoidHighTempoPeaks: Boolean(parsed.constraints?.avoidHighTempoPeaks),
              instrumentalFriendly: Boolean(parsed.constraints?.instrumentalFriendly),
            },
          });
        }
      }
      const savedExtraction = window.sessionStorage.getItem(EPHEMERAL_EXTRACTION_KEY);
      if (savedExtraction) {
        const parsedExtraction = JSON.parse(savedExtraction) as SessionExtractionPayload | null;
        const recs = parsedExtraction?.recommendations;
        const hasValidRecs =
          !recs ||
          (Array.isArray(recs.tracks) &&
            Array.isArray(recs.targetEmotions) &&
            Array.isArray(recs.constraintsActive) &&
            typeof recs.metrics?.coherenceScore === 'number');
        if (
          parsedExtraction &&
          (parsedExtraction.mode === 'in_browser' || parsedExtraction.mode === 'preview') &&
          hasValidRecs
        ) {
          setExtraction(parsedExtraction);
        } else {
          window.sessionStorage.removeItem(EPHEMERAL_EXTRACTION_KEY);
        }
      }
    } catch {
      // Ignore corrupt or blocked storage; display default sample safely.
    }

    // Check quietly if the signed-in visitor has linked Spotify in /account (skip unauthenticated 401).
    fetch('/api/auth/get-session')
      .then(async (sessionRes) => {
        if (!sessionRes.ok) return;
        const session = (await sessionRes.json()) as { user?: { id?: string } } | null;
        if (!session?.user?.id) return;
        const res = await fetch('/api/spotify/status');
        if (!res.ok) return;
        const data = (await res.json()) as {
          connected?: boolean;
          account?: { providerDisplayName?: string | null; providerEmail?: string | null } | null;
        };
        if (data.connected) {
          setSpotifyConnected(true);
          setSpotifyAccountName(
            data.account?.providerDisplayName ?? data.account?.providerEmail ?? 'Spotify'
          );
        }
      })
      .catch(() => undefined);
  }, []);

  const liveRec = extraction?.recommendations ?? null;
  const result = useMemo(() => buildPreviewResult(draft, extraction), [draft, extraction]);

  const rawTracks = liveRec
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
        dataLicense: t.dataLicense,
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
        dataLicense: 'sample',
      }));

  const activeTracks = rawTracks
    .filter((t) => !removedIds.has(t.id))
    .map((t, idx) => ({ ...t, position: idx + 1 }));

  const activeEmotions = liveRec ? liveRec.targetEmotions : result.targetEmotions;
  const activeConstraints = liveRec ? liveRec.constraintsActive : result.constraintsActive;
  const activeTitle = liveRec?.referenceTrack?.title ?? result.referenceTrack.title;

  const activeTrack = activeTrackId
    ? activeTracks.find((t) => t.id === activeTrackId) ?? null
    : null;
  const activeExplainKey = activeTrack
    ? `${activeTrack.id}:${draft.regulationMode}:${draft.constraints.avoidExcessiveSadness}:${draft.prompt}`
    : null;

  // Synthesize a brief plain-language writeup using the on-browser model when a user expands a track.
  useEffect(() => {
    if (!activeTrack || !activeExplainKey) return;
    if (
      explanationsRef.current[activeExplainKey] ||
      inFlightNotesRef.current.has(activeExplainKey)
    ) {
      return;
    }

    inFlightNotesRef.current.add(activeExplainKey);
    const cacheKey = activeExplainKey;
    const trackSnapshot = activeTrack;
    const totalCount = activeTracks.length;

    setExplanations((prev) => ({
      ...prev,
      [cacheKey]: { text: '', loading: true },
    }));

    import('@/lib/browser-ai/factory')
      .then(({ explainTrackMatchInBrowser }) =>
        explainTrackMatchInBrowser({
          prompt: draft.prompt,
          moodTags: draft.moodTags,
          regulationMode: draft.regulationMode,
          avoidExcessiveSadness: draft.constraints.avoidExcessiveSadness,
          referenceTrack: liveRec?.referenceTrack ?? extraction?.profile?.reference_track ?? null,
          track: {
            title: trackSnapshot.title,
            artist: trackSnapshot.artist,
            position: trackSnapshot.position,
            totalTracks: totalCount,
            tempoBpm: trackSnapshot.tempoBpm,
            valence: trackSnapshot.valence,
            arousal: trackSnapshot.arousal,
            nostalgia: trackSnapshot.nostalgia,
            sadness: trackSnapshot.sadness,
            acousticness: trackSnapshot.acousticness,
            matchReason: trackSnapshot.matchReason,
            transitionNote: trackSnapshot.transitionNote,
          },
        })
      )
      .then((res) => {
        setExplanations((prev) => ({
          ...prev,
          [cacheKey]: { text: res.text, loading: false },
        }));
      })
      .catch(() => {
        setExplanations((prev) => ({
          ...prev,
          [cacheKey]: { text: trackSnapshot.matchReason, loading: false },
        }));
      })
      .finally(() => {
        inFlightNotesRef.current.delete(cacheKey);
      });
  }, [
    activeExplainKey,
    activeTrack,
    activeTracks.length,
    draft.prompt,
    draft.moodTags,
    draft.regulationMode,
    draft.constraints.avoidExcessiveSadness,
    liveRec,
    extraction,
  ]);

  const avgVal =
    activeTracks.reduce((sum, t) => sum + t.valence, 0) / Math.max(activeTracks.length, 1);
  const avgAro =
    activeTracks.reduce((sum, t) => sum + t.arousal, 0) / Math.max(activeTracks.length, 1);

  // Re-run server sequence when changing mood direction or sadness cap on a live query.
  const applyLivePreferenceChange = async (nextDraft: DiscoveryRequestDraft) => {
    setDraft(nextDraft);
    try {
      window.sessionStorage.setItem(EPHEMERAL_SESSION_KEY, JSON.stringify(nextDraft));
    } catch {
      // noop
    }

    if (!liveRec || !extraction?.profile) return;

    setResequencing(true);
    setSavedPlaylistUrl(null);
    setPlaylistError(null);
    try {
      const updatedProfile = {
        ...extraction.profile,
        mood_regulation_mode: nextDraft.regulationMode,
        constraints: {
          ...extraction.profile.constraints,
          avoid_excessive_sadness: nextDraft.constraints.avoidExcessiveSadness,
        },
      };
      const res = await fetch('/api/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          moodTags: nextDraft.moodTags,
          regulationMode: nextDraft.regulationMode,
          constraints: nextDraft.constraints,
          profile: updatedProfile,
        }),
      });
      if (res.ok) {
        const nextPayload = (await res.json()) as SessionExtractionPayload;
        setExtraction(nextPayload);
        setRemovedIds(new Set());
        try {
          window.sessionStorage.setItem(EPHEMERAL_EXTRACTION_KEY, JSON.stringify(nextPayload));
        } catch {
          // noop
        }
      }
    } finally {
      setResequencing(false);
    }
  };

  const handleSaveToSpotify = async () => {
    if (activeTracks.length === 0) return;
    setSavingPlaylist(true);
    setPlaylistError(null);
    setSavedPlaylistUrl(null);
    try {
      const res = await fetch('/api/spotify/playlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `Afterhours · ${activeTitle}`.slice(0, 100),
          description: `Sequenced for ${draft.regulationMode} mood flow.`,
          isPublic: playlistPublic,
          tracks: activeTracks.map((t) => ({ title: t.title, artist: t.artist })),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        playlistUrl?: string;
        error?: string;
      };
      if (!res.ok || !body.playlistUrl) {
        setPlaylistError(body.error ?? 'Could not save playlist to Spotify.');
      } else {
        setSavedPlaylistUrl(body.playlistUrl);
      }
    } catch {
      setPlaylistError('Network error while saving to Spotify.');
    } finally {
      setSavingPlaylist(false);
    }
  };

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
    setRemovedIds(new Set());
    setActiveTrackId(null);
    setSavedPlaylistUrl(null);
    setPlaylistError(null);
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
    <main id="top" className="py-12 sm:py-16">
      <div className="ah-wrap flex flex-col gap-12">
        {/* Top navigation + quiet utility actions */}
        <header className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-[13.5px] font-medium no-underline transition-colors hover:text-[#eef0ec]"
              style={{ color: 'var(--muted)' }}
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              New prompt
            </Link>

            <div className="flex items-center gap-5 text-[13.5px]">
              <button
                type="button"
                onClick={handleCopyList}
                className="inline-flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 font-medium transition-colors hover:text-[#eef0ec]"
                style={{ color: copied ? 'var(--accent)' : 'var(--muted)' }}
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy list'}
              </button>
              <button
                type="button"
                onClick={handleClearSession}
                className="inline-flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 font-medium transition-colors hover:text-[#eef0ec]"
                style={{ color: cleared ? 'var(--accent)' : 'var(--muted)' }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {cleared ? 'Cleared' : 'Clear'}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <h1 className="ah-serif max-w-[20ch] text-[clamp(2.6rem,5.6vw,4.5rem)] leading-[0.99] tracking-[-0.025em]">
              {activeTitle}
            </h1>

            <div
              className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[14.5px]"
              style={{ color: 'var(--muted)' }}
            >
              <span>
                {liveRec?.referenceTrack?.artist
                  ? liveRec.referenceSource === 'musicbrainz_acousticbrainz'
                    ? `${liveRec.referenceTrack.artist} · Acoustic anchor via MusicBrainz`
                    : liveRec.referenceSource === 'musicbrainz'
                    ? `${liveRec.referenceTrack.artist} · Resolved via MusicBrainz`
                    : liveRec.referenceSource === 'layer_a_global'
                    ? `${liveRec.referenceTrack.artist} · Matched in global index`
                    : liveRec.referenceTrack.artist
                  : liveRec
                  ? 'Matched from the archive'
                  : 'Sample sequence (submit a prompt for live matches)'}
              </span>
              <span aria-hidden="true">&middot;</span>
              <span>{activeTracks.length} tracks</span>
              {liveRec ? (
                <>
                  <span aria-hidden="true">&middot;</span>
                  <span className="tabular-nums">
                    Flow {Math.round(liveRec.metrics.coherenceScore * 100)}%
                  </span>
                </>
              ) : null}
              <span aria-hidden="true">&middot;</span>
              <span>{activeConstraints.join(', ')}</span>
            </div>

            {spotifyConnected ? (
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleSaveToSpotify}
                  disabled={savingPlaylist || activeTracks.length === 0}
                  className="ah-btn-primary h-10 px-5 text-[13.5px]"
                >
                  {savingPlaylist ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Music2 className="h-3.5 w-3.5" />
                  )}
                  {savingPlaylist
                    ? 'Saving to Spotify'
                    : `Save to ${spotifyAccountName ?? 'Spotify'}`}
                </button>

                <label
                  className="inline-flex cursor-pointer items-center gap-2 text-[13px]"
                  style={{ color: 'var(--muted)' }}
                >
                  <input
                    type="checkbox"
                    checked={playlistPublic}
                    onChange={(e) => setPlaylistPublic(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#7fb896]"
                  />
                  <span>Make playlist public</span>
                </label>

                {savedPlaylistUrl ? (
                  <a
                    href={savedPlaylistUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[13.5px] font-medium no-underline hover:underline"
                    style={{ color: 'var(--accent)' }}
                  >
                    Open playlist
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : null}

                {playlistError ? (
                  <span role="alert" className="text-[13px]" style={{ color: '#f28b82' }}>
                    {playlistError}
                  </span>
                ) : null}
              </div>
            ) : (
              <p className="text-[13px]" style={{ color: 'var(--muted)' }}>
                Each track opens in Spotify search. To save playlists directly,{' '}
                <Link
                  href="/account"
                  className="no-underline hover:underline"
                  style={{ color: 'var(--ink-soft)' }}
                >
                  connect Spotify in Account
                </Link>
                .
              </p>
            )}
          </div>
        </header>

        {/* Arc + Tracklist */}
        <section className="flex flex-col" aria-labelledby="sequence-h">
          <h2 id="sequence-h" className="sr-only">
            Listening sequence
          </h2>

          <EmotionalArcRibbon
            tracks={activeTracks}
            activeTrackId={activeTrackId}
            onSelectTrack={handleSelectTrackFromArc}
          />

          <div className="divide-y border-b" style={{ borderColor: 'var(--line)' }}>
            {activeTracks.map((track) => {
              const isExpanded = activeTrackId === track.id;
              return (
                <article
                  id={`track-${track.id}`}
                  key={track.id}
                  className={`ah-track-row py-5 ${isExpanded ? 'ah-track-row--active px-3 -mx-3 rounded-xl' : ''}`}
                  style={{ borderColor: 'var(--line)' }}
                >
                  <div className="grid grid-cols-[58px_1fr] items-center gap-4 sm:grid-cols-[64px_1fr_auto] sm:gap-6">
                    <div
                      onClick={() => setActiveTrackId(isExpanded ? null : track.id)}
                      className="cursor-pointer"
                    >
                      <SleeveArt
                        position={track.position}
                        valence={track.valence}
                        arousal={track.arousal}
                        acousticness={track.acousticness}
                        tempoBpm={track.tempoBpm}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveTrackId(isExpanded ? null : track.id)}
                      aria-expanded={isExpanded}
                      className="flex min-w-0 cursor-pointer flex-col items-start gap-1 border-0 bg-transparent p-0 text-left"
                    >
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                        <span className="text-[17px] font-medium tracking-[-0.01em]" style={{ color: 'var(--ink)' }}>
                          {track.title}
                        </span>
                        <span className="text-[15px]" style={{ color: 'var(--ink-soft)' }}>
                          {track.artist}
                        </span>
                      </div>

                      <p className="text-[13.5px] leading-[1.45]" style={{ color: 'var(--muted)' }}>
                        {track.matchReason}
                      </p>
                    </button>

                    <div className="col-span-2 flex items-center justify-between gap-5 pl-[74px] sm:col-span-1 sm:justify-end sm:pl-0">
                      <div
                        className="ah-mono flex items-center gap-4 text-[12px] tabular-nums"
                        style={{ color: 'var(--muted)' }}
                      >
                        {track.score !== null ? (
                          <span style={{ color: 'var(--accent)' }}>
                            {Math.round(track.score * 100)}%
                          </span>
                        ) : null}
                        <span>{track.tempoBpm} bpm</span>
                        <span className="hidden md:inline">{track.durationLabel}</span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <a
                          href={track.spotifySearchUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 whitespace-nowrap text-[13.5px] font-medium no-underline transition-colors hover:text-[#7fb896]"
                          style={{ color: 'var(--ink-soft)' }}
                        >
                          Spotify
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                        {activeTracks.length > 2 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setRemovedIds((prev) => new Set([...prev, track.id]))
                            }
                            aria-label={`Remove ${track.title} from sequence`}
                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 transition-colors hover:text-[#f28b82]"
                            style={{ color: 'var(--muted)' }}
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => setActiveTrackId(isExpanded ? null : track.id)}
                          aria-label={isExpanded ? 'Hide match explanation' : 'Show why this track matches'}
                          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 transition-colors hover:text-[#eef0ec]"
                          style={{ color: 'var(--muted)' }}
                        >
                          <ChevronDown
                            className={`h-4 w-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    </div>
                  </div>

                  {isExpanded ? (() => {
                    const cacheKey = `${track.id}:${draft.regulationMode}:${draft.constraints.avoidExcessiveSadness}:${draft.prompt}`;
                    const note = explanations[cacheKey];
                    return (
                      <div
                        className="mt-4 flex flex-col gap-2 border-t pt-4 pl-0 text-[14px] leading-[1.6] sm:pl-[88px]"
                        style={{ borderColor: 'var(--line)' }}
                      >
                        {note?.loading ? (
                          <p className="inline-flex items-center gap-2 text-[13.5px]" style={{ color: 'var(--muted)' }}>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: 'var(--accent)' }} />
                            Writing match note in your browser…
                          </p>
                        ) : (
                          <p style={{ color: 'var(--ink-soft)' }}>
                            {note?.text || track.matchReason}
                          </p>
                        )}
                        <p className="text-[12.5px]" style={{ color: 'var(--muted)' }}>
                          {track.album}
                          {track.releaseYear ? ` · ${track.releaseYear}` : ''}
                          {' · '}
                          {track.tempoBpm} BPM
                          {' · '}
                          {friendlySourceLabel(track.dataLicense)}
                        </p>
                      </div>
                    );
                  })() : null}
                </article>
              );
            })}
          </div>
        </section>

        {/* Quiet open session profile below the music */}
        <section
          className="grid gap-12 border-t pt-12 lg:grid-cols-12 lg:items-start"
          style={{ borderColor: 'var(--line)' }}
          aria-label="Session profile"
        >
          <div className="flex flex-col gap-8 lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="ah-serif text-[clamp(1.65rem,3vw,2.2rem)] leading-tight">
                  Session profile
                </h2>
                <span className="ah-mono tabular-nums" style={{ color: 'var(--muted)' }}>
                  Avg Val {avgVal.toFixed(2)} &middot; Aro {avgAro.toFixed(2)}
                </span>
              </div>

              <div className="mt-6 flex flex-col gap-4">
                {activeEmotions.map((item) => (
                  <div
                    key={item.key}
                    className="grid grid-cols-[108px_1fr_42px] items-center gap-4 text-[14px]"
                  >
                    <span style={{ color: 'var(--ink-soft)' }}>{item.label}</span>
                    <div
                      className="h-[2px] w-full overflow-hidden"
                      style={{ backgroundColor: 'rgba(238, 240, 236, 0.12)' }}
                      aria-hidden="true"
                    >
                      <div
                        className="h-full"
                        style={{
                          width: `${Math.round(item.value * 100)}%`,
                          backgroundColor: item.key === 'sadness' ? '#687069' : 'var(--accent)',
                        }}
                      />
                    </div>
                    <span className="ah-mono text-right tabular-nums" style={{ color: 'var(--muted)' }}>
                      {item.value.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t pt-6" style={{ borderColor: 'var(--line)' }}>
              <div className="flex flex-wrap items-center gap-5" role="group" aria-label="Mood direction">
                {(Object.keys(REGULATION_MODE_META) as MoodRegulationMode[]).map((mode) => {
                  const active = draft.regulationMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      disabled={resequencing}
                      aria-pressed={active}
                      onClick={() =>
                        applyLivePreferenceChange({ ...draft, regulationMode: mode })
                      }
                      className="cursor-pointer border-0 border-b-2 bg-transparent pb-1 text-[14px] font-medium transition-colors disabled:opacity-50"
                      style={{
                        borderColor: active ? 'var(--accent)' : 'transparent',
                        color: active ? 'var(--ink)' : 'var(--muted)',
                      }}
                    >
                      {REGULATION_MODE_META[mode].label}
                    </button>
                  );
                })}
                {resequencing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: 'var(--accent)' }} />
                ) : null}
              </div>

              <label className="inline-flex w-fit cursor-pointer items-center gap-2 text-[13.5px]" style={{ color: 'var(--muted)' }}>
                <input
                  type="checkbox"
                  disabled={resequencing}
                  checked={draft.constraints.avoidExcessiveSadness}
                  onChange={(e) =>
                    applyLivePreferenceChange({
                      ...draft,
                      constraints: {
                        ...draft.constraints,
                        avoidExcessiveSadness: e.target.checked,
                      },
                    })
                  }
                  className="h-4 w-4 accent-[#7fb896]"
                />
                <span>Cap sadness at 0.50</span>
              </label>
            </div>
          </div>

          <div className="lg:col-span-5">
            <CircumplexPlot
              points={plotPoints}
              ariaLabel="Sequenced tracks plotted by valence and arousal"
            />
            <p className="mt-2 border-t pt-3 text-[13px]" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
              Valence and arousal coordinates for the sequence above. Hover a numbered marker to inspect.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
