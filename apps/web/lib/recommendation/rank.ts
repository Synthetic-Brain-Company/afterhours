import { DEFAULT_SCORING_WEIGHTS } from '@afterhours/shared';
import { cosineSimilarity, type CandidateTrack, type PreferenceVectors } from './vectors';

export interface ScoringWeights {
  emotional: number;
  musical: number;
  lyrical: number;
  discovery: number;
}

export interface ScoredCandidate {
  track: CandidateTrack;
  score: number;
  breakdown: {
    emotional: number;
    musical: number;
    lyrical: number | null;
    discovery: number;
    constraintPenalty: number;
  };
  matchReason: string;
}

function buildMatchReason(
  track: CandidateTrack,
  prefs: PreferenceVectors,
  emoSim: number,
  musSim: number
): string {
  const parts: string[] = [];
  if (emoSim >= 0.94) {
    parts.push('Strong emotional vector match');
  } else if (emoSim >= 0.85) {
    parts.push('Close emotional contour');
  } else {
    parts.push('Contrasting emotional shade for range');
  }

  if (musSim >= 0.94) {
    parts.push(`matching acoustic texture (${Math.round(track.acousticness * 100)}% acoustic)`);
  } else if (track.instrumentalness >= 0.7 && prefs.constraints.instrumentalFriendly) {
    parts.push('instrumental arrangement aligns with your filter');
  } else {
    parts.push(`${Math.round(track.tempoBpm)} BPM pacing`);
  }

  if (prefs.constraints.avoidExcessiveSadness && track.gems.sadness <= 0.45) {
    parts.push('keeps sadness restrained');
  }

  return `${parts[0]}; ${parts.slice(1).join(', ')}.`;
}

export function rankCandidates(opts: {
  candidates: CandidateTrack[];
  preferences: PreferenceVectors;
  referenceTrackId?: string | null;
  referenceArtistId?: string | null;
  weights?: Partial<ScoringWeights>;
}): ScoredCandidate[] {
  const w: ScoringWeights = {
    emotional: opts.weights?.emotional ?? DEFAULT_SCORING_WEIGHTS.emotional,
    musical: opts.weights?.musical ?? DEFAULT_SCORING_WEIGHTS.musical,
    lyrical: opts.weights?.lyrical ?? DEFAULT_SCORING_WEIGHTS.lyrical,
    discovery: opts.weights?.discovery ?? DEFAULT_SCORING_WEIGHTS.discovery,
  };

  const results: ScoredCandidate[] = [];

  for (const track of opts.candidates) {
    // Hard negative constraints
    if (
      opts.preferences.constraints.maxSadness !== null &&
      track.gems.sadness > opts.preferences.constraints.maxSadness
    ) {
      continue;
    }
    if (
      opts.preferences.constraints.maxTempoBpm !== null &&
      track.tempoBpm > opts.preferences.constraints.maxTempoBpm
    ) {
      continue;
    }

    const emotional = cosineSimilarity(opts.preferences.emotionVector, track.emotionVector);
    const musical = cosineSimilarity(opts.preferences.musicalVector, track.musicalVector);

    const hasLyrical =
      opts.preferences.lyricalVector !== null &&
      track.lyricalVector !== null &&
      opts.preferences.lyricalVector.length === track.lyricalVector.length;
    const lyrical = hasLyrical
      ? cosineSimilarity(opts.preferences.lyricalVector!, track.lyricalVector!)
      : null;

    // Controlled discovery value: rewards different artists & balanced novelty without going off-mood.
    const isRefTrack = opts.referenceTrackId && track.id === opts.referenceTrackId;
    const isSameArtist = opts.referenceArtistId && track.artistId === opts.referenceArtistId;
    let discovery = isRefTrack ? 0.5 : isSameArtist ? 0.35 : 0.78;
    // Slight bonus for songs in sweet-spot emotional similarity that bring fresh instrumentation
    if (!isSameArtist && emotional >= 0.85 && track.musicalComplexity >= 0.55) {
      discovery = Math.min(1, discovery + 0.12);
    }

    // Renormalize weights across available modalities when lyrical embedding is absent.
    const totalWeight = w.emotional + w.musical + (hasLyrical ? w.lyrical : 0) + w.discovery;
    const weighted =
      (w.emotional * emotional +
        w.musical * musical +
        (hasLyrical ? w.lyrical * (lyrical ?? 0) : 0) +
        w.discovery * discovery) /
      Math.max(totalWeight, 0.0001);

    let constraintPenalty = 0;
    if (opts.preferences.constraints.avoidAggressiveVocals && track.musicIntense > 0.6) {
      constraintPenalty += 0.15;
    }
    if (opts.preferences.constraints.instrumentalFriendly && track.instrumentalness >= 0.65) {
      constraintPenalty -= 0.05; // modest preference boost
    }

    const finalScore = Math.max(0, Math.min(1, Number((weighted - constraintPenalty).toFixed(4))));

    results.push({
      track,
      score: finalScore,
      breakdown: {
        emotional: Number(emotional.toFixed(4)),
        musical: Number(musical.toFixed(4)),
        lyrical: lyrical !== null ? Number(lyrical.toFixed(4)) : null,
        discovery: Number(discovery.toFixed(4)),
        constraintPenalty: Number(constraintPenalty.toFixed(4)),
      },
      matchReason: isRefTrack
        ? 'Reference anchor recording for this listening sequence.'
        : buildMatchReason(track, opts.preferences, emotional, musical),
    });
  }

  return results.sort((a, b) => b.score - a.score);
}

/**
 * Simple genre-only baseline ranker used strictly for offline comparison tests.
 */
export function rankGenreBaseline(opts: {
  candidates: CandidateTrack[];
  targetGenres: string[];
  limit?: number;
}): CandidateTrack[] {
  const target = new Set(opts.targetGenres.map((g) => g.toLowerCase()));
  const scored = opts.candidates.map((track) => {
    const overlap = track.tags
      .filter((t) => t.category === 'genre' && target.has(t.tag.toLowerCase()))
      .reduce((sum, t) => sum + t.weight, 0);
    return { track, overlap };
  });
  return scored
    .sort((a, b) => b.overlap - a.overlap || a.track.title.localeCompare(b.track.title))
    .slice(0, opts.limit ?? 8)
    .map((s) => s.track);
}
