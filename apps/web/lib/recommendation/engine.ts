import { GEMS_DIMENSIONS, type MoodRegulationMode } from '@afterhours/shared';
import type { PreferenceProfile } from '@/lib/ai/schemas';
import { parseTrackTitle } from '@/lib/music/normalize';
import { diversifyCandidatesWithTrace } from './diversity';
import { resolveExternalReferenceTrack } from './external-ref';
import { rankCandidatesWithTrace } from './rank';
import {
  findReferenceTrackInLayerA,
  findReferenceTrackInNeon,
  retrieveCandidatesWithTraceFromNeon,
} from './retrieve';
import { sequencePlaylist, type SequenceMetrics } from './sequence';
import { buildPreferenceVectors } from './vectors';

export const ALGORITHM_VERSION = 'hybrid-v2-calibrated';
export const CATALOGUE_VERSION = 'two-layer-v1';

export interface RecommendedTrackDTO {
  id: string;
  position: number;
  title: string;
  artist: string;
  album: string;
  releaseYear: number | null;
  durationLabel: string;
  tempoBpm: number;
  valence: number;
  arousal: number;
  nostalgia: number;
  tenderness: number;
  peacefulness: number;
  sadness: number;
  acousticness: number;
  score: number;
  breakdown: {
    emotional: number;
    musical: number;
    genre: number | null;
    lyrical: number | null;
    discovery: number;
  };
  matchReason: string;
  transitionNote: string;
  spotifySearchUrl: string;
  dataLicense: string;
  labelStatus: string;
}

export interface TracedCandidateRecord {
  trackId: string | null;
  mbid: string | null;
  title: string;
  artist: string;
  dataSource: string;
  enrichmentLevel: string;
  featureConfidence: number;
  retrievalChannel: string;
  retrievalRank: number;
  initialRank: number;
  rerankedRank: number | null;
  finalPosition: number | null;
  selected: boolean;
  rejectionReason: string | null;
  emotionalSimilarity: number | null;
  musicalSimilarity: number | null;
  genreSimilarity: number | null;
  languageRegionMatch: number | null;
  eraMatch: number | null;
  lyricalSimilarity: number | null;
  hardConstraintPassed: boolean;
  softPenalty: number;
  missingFeatureCount: number;
  discoveryContribution: number;
  finalScore: number | null;
  scoringBreakdownJson: Record<string, unknown> | null;
  diversityDecision: string | null;
  sequencingDecision: string | null;
  selectionReason: string | null;
}

export interface TracedResultRecord {
  position: number;
  trackId: string | null;
  musicbrainzRecordingId: string | null;
  isrc: string | null;
  spotifyTrackId: string | null;
  title: string;
  artist: string;
  album: string;
  releaseYear: number | null;
  tempoBpm: number;
  score: number;
  featureConfidence: number;
  selectionReason: string;
  transitionNote: string;
  spotifySearchUrl: string;
  dataLicense: string;
  labelStatus: string;
}

export interface EngineTraceEvent {
  stage: string;
  level: 'info' | 'warn' | 'error';
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface EngineExecutionTrace {
  algorithmVersion: string;
  catalogueVersion: string;
  listeningMode: 'reference' | 'mood' | 'hybrid';
  emotionQueryVector: number[];
  musicalQueryVector: number[];
  retrievalStrategy: string;
  channelCounts: {
    vector_knn: number;
    facet_match: number;
    layer_a_cf: number;
    reference_direct: number;
    total_unique: number;
  };
  referenceResolution: {
    requestedTitle: string | null;
    requestedArtist: string | null;
    resolved: boolean;
    source: string | null;
    resolvedTrackId: string | null;
    resolvedMbid: string | null;
    resolvedTitle: string | null;
    resolvedArtist: string | null;
  };
  missingFeatureStats: {
    missingLanguage: number;
    missingCountry: number;
    missingYear: number;
    missingIsrc: number;
    missingLyrical: number;
  };
  candidates: TracedCandidateRecord[];
  resultSnapshots: TracedResultRecord[];
  events: EngineTraceEvent[];
}

export interface EngineRecommendationOutput {
  source: 'neon_pgvector';
  algorithmVersion: string;
  referenceResolved: boolean;
  referenceSource: 'catalogue' | 'layer_a_global' | 'musicbrainz_acousticbrainz' | 'musicbrainz' | null;
  referenceTrack: { title: string; artist: string } | null;
  regulationMode: MoodRegulationMode;
  targetEmotions: Array<{ label: string; key: string; value: number }>;
  constraintsActive: string[];
  candidateCount: number;
  filteredCount: number;
  metrics: SequenceMetrics;
  tracks: RecommendedTrackDTO[];
  trace: EngineExecutionTrace;
}

function formatDuration(ms: number | null): string {
  if (!ms || ms <= 0) return '—';
  const totalSec = Math.round(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export async function runHybridRecommendationEngine(opts: {
  databaseUrl: string;
  prompt?: string;
  moodTags: string[];
  regulationMode: MoodRegulationMode;
  constraints: {
    avoidExcessiveSadness: boolean;
    avoidHighTempoPeaks: boolean;
    instrumentalFriendly: boolean;
  };
  profile?: PreferenceProfile | null;
  targetCount?: number;
}): Promise<EngineRecommendationOutput> {
  const events: EngineTraceEvent[] = [];
  const requestedTitle = opts.profile?.reference_track?.title ?? null;
  const requestedArtist = opts.profile?.reference_track?.artist ?? null;

  const refTitleNorm = requestedTitle
    ? parseTrackTitle(requestedTitle).normalized
    : null;

  let refTrack = await findReferenceTrackInNeon({
    databaseUrl: opts.databaseUrl,
    normalizedTitle: refTitleNorm,
    artistHint: requestedArtist,
    promptText: opts.prompt,
  });

  let referenceSource: EngineRecommendationOutput['referenceSource'] = refTrack ? 'catalogue' : null;
  if (!refTrack && refTitleNorm) {
    const layerARef = await findReferenceTrackInLayerA({
      databaseUrl: opts.databaseUrl,
      normalizedTitle: refTitleNorm,
      artistHint: requestedArtist,
    });
    if (layerARef) {
      refTrack = layerARef;
      referenceSource = layerARef.source === 'layer_a_global' ? 'layer_a_global' : 'catalogue';
    }
  }
  if (!refTrack && requestedTitle) {
    const extRef = await resolveExternalReferenceTrack({
      title: requestedTitle,
      artist: requestedArtist,
      profile: opts.profile,
    });
    if (extRef) {
      refTrack = extRef;
      referenceSource =
        extRef.source === 'musicbrainz_acousticbrainz'
          ? 'musicbrainz_acousticbrainz'
          : 'musicbrainz';
    } else {
      events.push({
        stage: 'reference_resolution',
        level: 'warn',
        code: 'REFERENCE_UNRESOLVED',
        message: 'Requested reference recording did not resolve cleanly in local or external indexes.',
        details: { requestedTitle, requestedArtist },
      });
    }
  }

  const isCatalogueReference = referenceSource === 'catalogue';
  const listeningMode: 'reference' | 'mood' | 'hybrid' =
    requestedTitle && (opts.moodTags.length > 0 || (opts.profile?.genre_hints.length ?? 0) > 0)
      ? 'hybrid'
      : requestedTitle
      ? 'reference'
      : 'mood';

  const preferences = buildPreferenceVectors({
    moodTags: opts.moodTags,
    regulationMode: opts.regulationMode,
    constraints: opts.constraints,
    profile: opts.profile,
    referenceTrack: refTrack,
  });

  const retrieval = await retrieveCandidatesWithTraceFromNeon({
    databaseUrl: opts.databaseUrl,
    emotionVector: preferences.emotionVector,
    musicalVector: preferences.musicalVector,
    genrePreferences: preferences.genrePreferences,
    languagePreferences: preferences.languagePreferences,
    countryPreferences: preferences.countryPreferences,
    eraDecade: preferences.eraDecade,
    referenceMbid: refTrack?.musicbrainzRecordingId ?? null,
    maxSadness: preferences.constraints.maxSadness,
    maxTempoBpm: preferences.constraints.maxTempoBpm,
    limit: 120,
  });

  const candidates = [...retrieval.candidates];
  let directRefAdded = 0;

  // Always include the resolved catalogue reference track in ranking even if filters/distance exclude it.
  if (refTrack && isCatalogueReference && !candidates.some((c) => c.id === refTrack.id)) {
    candidates.unshift(refTrack);
    retrieval.channelById.set(refTrack.id, {
      retrievalChannel: 'reference_direct',
      retrievalRank: 0,
    });
    directRefAdded = 1;
  }

  if (candidates.length === 0) {
    events.push({
      stage: 'candidate_retrieval',
      level: 'warn',
      code: 'NO_CANDIDATES',
      message: 'Retrieval returned zero candidates matching constraints.',
    });
  }

  const { ranked, rejected } = rankCandidatesWithTrace({
    candidates,
    preferences,
    referenceTrackId: isCatalogueReference ? refTrack?.id ?? null : null,
    referenceArtistId: isCatalogueReference ? refTrack?.artistId ?? null : null,
  });

  if (candidates.length > 0 && ranked.length === 0) {
    events.push({
      stage: 'ranking',
      level: 'warn',
      code: 'ALL_REJECTED_BY_CONSTRAINTS',
      message: 'All retrieved candidates failed active hard constraints.',
      details: { retrievedCount: candidates.length, rejectedCount: rejected.length },
    });
  }

  const { selected: diversified, decisions: diversityDecisions } = diversifyCandidatesWithTrace(ranked, {
    targetCount: opts.targetCount ?? 8,
    maxPerArtist: 1,
    keepReferenceId: isCatalogueReference ? refTrack?.id ?? null : null,
  });

  const { sequenced, metrics } = sequencePlaylist(
    diversified,
    preferences.regulationMode,
    isCatalogueReference ? refTrack?.id ?? null : null
  );

  const sequencedById = new Map(sequenced.map((s) => [s.track.id, s]));
  const rerankedRankById = new Map(ranked.map((r, i) => [r.track.id, i + 1]));

  const missingStats = {
    missingLanguage: 0,
    missingCountry: 0,
    missingYear: 0,
    missingIsrc: 0,
    missingLyrical: 0,
  };
  for (const c of candidates) {
    if (!c.language) missingStats.missingLanguage++;
    if (!c.artistCountry) missingStats.missingCountry++;
    if (c.releaseYear === null) missingStats.missingYear++;
    if (!c.isrc) missingStats.missingIsrc++;
    if (c.lyricalVector === null) missingStats.missingLyrical++;
  }

  const tracedCandidates: TracedCandidateRecord[] = [];
  for (const r of ranked) {
    const t = r.track;
    const ch = retrieval.channelById.get(t.id) ?? {
      retrievalChannel: 'vector_knn' as const,
      retrievalRank: r.initialRank,
    };
    const seq = sequencedById.get(t.id);
    const divDecision = diversityDecisions.get(t.id) ?? null;
    tracedCandidates.push({
      trackId: t.id,
      mbid: t.musicbrainzRecordingId ?? null,
      title: t.title,
      artist: t.artist,
      dataSource: t.source,
      enrichmentLevel:
        t.dataLicense.includes('acousticbrainz') || t.source.includes('acousticbrainz')
          ? 'layer_b_acoustic'
          : t.source === 'dev_seed'
          ? 'studio_anchor'
          : 'metadata',
      featureConfidence: t.confidence,
      retrievalChannel: ch.retrievalChannel,
      retrievalRank: ch.retrievalRank,
      initialRank: r.initialRank,
      rerankedRank: rerankedRankById.get(t.id) ?? null,
      finalPosition: seq ? seq.position : null,
      selected: Boolean(seq),
      rejectionReason: seq ? null : divDecision,
      emotionalSimilarity: r.breakdown.emotional,
      musicalSimilarity: r.breakdown.musical,
      genreSimilarity: r.breakdown.genre,
      languageRegionMatch: r.breakdown.languageRegionMatch,
      eraMatch: r.breakdown.eraMatch,
      lyricalSimilarity: r.breakdown.lyrical,
      hardConstraintPassed: true,
      softPenalty: r.breakdown.constraintPenalty,
      missingFeatureCount: r.breakdown.missingFeatureCount,
      discoveryContribution: r.breakdown.discovery,
      finalScore: r.score,
      scoringBreakdownJson: r.breakdown,
      diversityDecision: divDecision,
      sequencingDecision: seq ? seq.sequencingDecision : null,
      selectionReason: seq ? r.matchReason : null,
    });
  }

  for (const rej of rejected) {
    const t = rej.track;
    const ch = retrieval.channelById.get(t.id) ?? {
      retrievalChannel: 'vector_knn' as const,
      retrievalRank: rej.initialRank,
    };
    tracedCandidates.push({
      trackId: t.id,
      mbid: t.musicbrainzRecordingId ?? null,
      title: t.title,
      artist: t.artist,
      dataSource: t.source,
      enrichmentLevel:
        t.dataLicense.includes('acousticbrainz') || t.source.includes('acousticbrainz')
          ? 'layer_b_acoustic'
          : 'metadata',
      featureConfidence: t.confidence,
      retrievalChannel: ch.retrievalChannel,
      retrievalRank: ch.retrievalRank,
      initialRank: rej.initialRank,
      rerankedRank: null,
      finalPosition: null,
      selected: false,
      rejectionReason: rej.rejectionReason,
      emotionalSimilarity: null,
      musicalSimilarity: null,
      genreSimilarity: null,
      languageRegionMatch: null,
      eraMatch: null,
      lyricalSimilarity: null,
      hardConstraintPassed: false,
      softPenalty: 0,
      missingFeatureCount: rej.missingFeatureCount,
      discoveryContribution: 0,
      finalScore: null,
      scoringBreakdownJson: null,
      diversityDecision: 'rejected_hard_constraint',
      sequencingDecision: null,
      selectionReason: null,
    });
  }

  const constraintsActive: string[] = [];
  if (preferences.constraints.maxSadness !== null) {
    constraintsActive.push(`Sadness capped at ${preferences.constraints.maxSadness.toFixed(2)}`);
  }
  if (preferences.constraints.maxTempoBpm !== null) {
    constraintsActive.push(`Tempo peaks under ${preferences.constraints.maxTempoBpm} BPM`);
  }
  if (preferences.constraints.instrumentalFriendly) {
    constraintsActive.push('Instrumental textures boosted');
  }
  if (constraintsActive.length === 0) {
    constraintsActive.push('No hard filters active');
  }

  const labelMap: Record<string, string> = {
    nostalgia: 'Nostalgia',
    tenderness: 'Tenderness',
    peacefulness: 'Peacefulness',
    wonder: 'Wonder',
    sadness: 'Sadness',
  };

  const targetEmotions = ['nostalgia', 'tenderness', 'peacefulness', 'wonder', 'sadness'].map(
    (key) => {
      const idx = GEMS_DIMENSIONS.indexOf(key as (typeof GEMS_DIMENSIONS)[number]);
      return {
        label: labelMap[key],
        key,
        value: Number((preferences.emotionVector[idx + 2] ?? 0.5).toFixed(2)),
      };
    }
  );

  const tracks: RecommendedTrackDTO[] = [];
  const resultSnapshots: TracedResultRecord[] = [];
  for (const item of sequenced) {
    const searchUrl = `https://open.spotify.com/search/${encodeURIComponent(
      `${item.track.title} ${item.track.artist}`
    )}`;
    tracks.push({
      id: item.track.id,
      position: item.position,
      title: item.track.title,
      artist: item.track.artist,
      album: item.track.album,
      releaseYear: item.track.releaseYear,
      durationLabel: formatDuration(item.track.durationMs),
      tempoBpm: Math.round(item.track.tempoBpm),
      valence: Number(item.track.valence.toFixed(2)),
      arousal: Number(item.track.arousal.toFixed(2)),
      nostalgia: Number(item.track.gems.nostalgia.toFixed(2)),
      tenderness: Number(item.track.gems.tenderness.toFixed(2)),
      peacefulness: Number(item.track.gems.peacefulness.toFixed(2)),
      sadness: Number(item.track.gems.sadness.toFixed(2)),
      acousticness: Number(item.track.acousticness.toFixed(2)),
      score: item.score,
      breakdown: {
        emotional: item.breakdown.emotional,
        musical: item.breakdown.musical,
        genre: item.breakdown.genre,
        lyrical: item.breakdown.lyrical,
        discovery: item.breakdown.discovery,
      },
      matchReason: item.matchReason,
      transitionNote: item.transitionNote,
      spotifySearchUrl: searchUrl,
      dataLicense: item.track.dataLicense,
      labelStatus: item.track.labelStatus,
    });

    resultSnapshots.push({
      position: item.position,
      trackId: item.track.id,
      musicbrainzRecordingId: item.track.musicbrainzRecordingId ?? null,
      isrc: item.track.isrc ?? null,
      spotifyTrackId: item.track.spotifyTrackId ?? null,
      title: item.track.title,
      artist: item.track.artist,
      album: item.track.album,
      releaseYear: item.track.releaseYear,
      tempoBpm: Number(item.track.tempoBpm.toFixed(1)),
      score: item.score,
      featureConfidence: item.track.confidence,
      selectionReason: item.matchReason,
      transitionNote: item.transitionNote,
      spotifySearchUrl: searchUrl,
      dataLicense: item.track.dataLicense,
      labelStatus: item.track.labelStatus,
    });
  }

  return {
    source: 'neon_pgvector',
    algorithmVersion: ALGORITHM_VERSION,
    referenceResolved: Boolean(refTrack),
    referenceSource,
    referenceTrack: refTrack ? { title: refTrack.title, artist: refTrack.artist } : null,
    regulationMode: preferences.regulationMode,
    targetEmotions,
    constraintsActive,
    candidateCount: candidates.length,
    filteredCount: ranked.length,
    metrics,
    tracks,
    trace: {
      algorithmVersion: ALGORITHM_VERSION,
      catalogueVersion: CATALOGUE_VERSION,
      listeningMode,
      emotionQueryVector: preferences.emotionVector,
      musicalQueryVector: preferences.musicalVector,
      retrievalStrategy: retrieval.retrievalStrategy,
      channelCounts: {
        ...retrieval.channelCounts,
        reference_direct: directRefAdded,
      },
      referenceResolution: {
        requestedTitle,
        requestedArtist,
        resolved: Boolean(refTrack),
        source: referenceSource,
        resolvedTrackId: isCatalogueReference ? refTrack?.id ?? null : null,
        resolvedMbid: refTrack?.musicbrainzRecordingId ?? null,
        resolvedTitle: refTrack?.title ?? null,
        resolvedArtist: refTrack?.artist ?? null,
      },
      missingFeatureStats: missingStats,
      candidates: tracedCandidates,
      resultSnapshots,
      events,
    },
  };
}
