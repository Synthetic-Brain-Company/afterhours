import { GEMS_DIMENSIONS, type MoodRegulationMode } from '@afterhours/shared';
import type { PreferenceProfile } from '@/lib/ai/schemas';
import { parseTrackTitle } from '@/lib/music/normalize';
import { diversifyCandidates } from './diversity';
import { resolveExternalReferenceTrack } from './external-ref';
import { rankCandidates } from './rank';
import {
  findReferenceTrackInLayerA,
  findReferenceTrackInNeon,
  retrieveCandidatesFromNeon,
} from './retrieve';
import { sequencePlaylist, type SequenceMetrics } from './sequence';
import { buildPreferenceVectors } from './vectors';

export const ALGORITHM_VERSION = 'hybrid-v2-calibrated';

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
  const refTitleNorm = opts.profile?.reference_track?.title
    ? parseTrackTitle(opts.profile.reference_track.title).normalized
    : null;
  const refArtistHint = opts.profile?.reference_track?.artist ?? null;

  let refTrack = await findReferenceTrackInNeon({
    databaseUrl: opts.databaseUrl,
    normalizedTitle: refTitleNorm,
    artistHint: refArtistHint,
    promptText: opts.prompt,
  });

  let referenceSource: EngineRecommendationOutput['referenceSource'] = refTrack ? 'catalogue' : null;
  if (!refTrack && refTitleNorm) {
    const layerARef = await findReferenceTrackInLayerA({
      databaseUrl: opts.databaseUrl,
      normalizedTitle: refTitleNorm,
      artistHint: refArtistHint,
    });
    if (layerARef) {
      refTrack = layerARef;
      referenceSource = layerARef.source === 'layer_a_global' ? 'layer_a_global' : 'catalogue';
    }
  }
  if (!refTrack && opts.profile?.reference_track?.title) {
    const extRef = await resolveExternalReferenceTrack({
      title: opts.profile.reference_track.title,
      artist: refArtistHint,
      profile: opts.profile,
    });
    if (extRef) {
      refTrack = extRef;
      referenceSource =
        extRef.source === 'musicbrainz_acousticbrainz'
          ? 'musicbrainz_acousticbrainz'
          : 'musicbrainz';
    }
  }

  const isCatalogueReference = referenceSource === 'catalogue';

  const preferences = buildPreferenceVectors({
    moodTags: opts.moodTags,
    regulationMode: opts.regulationMode,
    constraints: opts.constraints,
    profile: opts.profile,
    referenceTrack: refTrack,
  });

  const candidates = await retrieveCandidatesFromNeon({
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

  // Always include the resolved catalogue reference track in ranking even if filters/distance exclude it.
  // External MusicBrainz anchors stay outside candidate rows so playlist items are strictly verified archive tracks.
  if (refTrack && isCatalogueReference && !candidates.some((c) => c.id === refTrack.id)) {
    candidates.unshift(refTrack);
  }

  const ranked = rankCandidates({
    candidates,
    preferences,
    referenceTrackId: isCatalogueReference ? refTrack?.id ?? null : null,
    referenceArtistId: isCatalogueReference ? refTrack?.artistId ?? null : null,
  });

  const diversified = diversifyCandidates(ranked, {
    targetCount: opts.targetCount ?? 8,
    maxPerArtist: 1,
    keepReferenceId: isCatalogueReference ? refTrack?.id ?? null : null,
  });

  const { sequenced, metrics } = sequencePlaylist(
    diversified,
    preferences.regulationMode,
    isCatalogueReference ? refTrack?.id ?? null : null
  );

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

  const tracks: RecommendedTrackDTO[] = sequenced.map((item) => ({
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
    spotifySearchUrl: `https://open.spotify.com/search/${encodeURIComponent(
      `${item.track.title} ${item.track.artist}`
    )}`,
    dataLicense: item.track.dataLicense,
    labelStatus: item.track.labelStatus,
  }));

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
  };
}
