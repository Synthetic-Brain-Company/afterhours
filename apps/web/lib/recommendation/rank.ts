import {
  cosineSimilarity,
  weightedCalibratedSimilarity,
  type CandidateTrack,
  type PreferenceVectors,
} from './vectors';

export interface ScoringWeights {
  emotional: number;
  musical: number;
  genre: number;
  lyrical: number;
  discovery: number;
}

export interface ScoredCandidate {
  track: CandidateTrack;
  score: number;
  initialRank: number;
  breakdown: {
    emotional: number;
    musical: number;
    genre: number | null;
    languageRegionMatch: number | null;
    eraMatch: number | null;
    lyrical: number | null;
    discovery: number;
    constraintPenalty: number;
    missingFeatureCount: number;
  };
  matchReason: string;
}

export interface RejectedCandidate {
  track: CandidateTrack;
  initialRank: number;
  rejectionReason: string;
  missingFeatureCount: number;
}

const DEFAULT_CALIBRATED_WEIGHTS: ScoringWeights = {
  emotional: 0.40,
  musical: 0.36,
  genre: 0.14,
  lyrical: 0.12,
  discovery: 0.10,
};

function buildMatchReason(
  track: CandidateTrack,
  prefs: PreferenceVectors,
  emoSim: number,
  musSim: number,
  genreMatches: string[]
): string {
  const parts: string[] = [];
  if (genreMatches.length > 0) {
    parts.push(`Matches ${genreMatches.slice(0, 2).join(' / ')}`);
  } else if (emoSim >= 0.85) {
    parts.push('Strong emotional alignment');
  } else if (emoSim >= 0.72) {
    parts.push('Close emotional fit');
  } else {
    parts.push('Contrasting emotional shade');
  }

  if (track.acousticness >= 0.75) {
    parts.push(`${Math.round(track.acousticness * 100)}% acoustic texture`);
  } else if (track.musicContemporary >= 0.65 && track.acousticness <= 0.25) {
    parts.push('electronic/modern production');
  } else if (track.musicIntense >= 0.6) {
    parts.push('high-intensity drive');
  } else if (track.instrumentalness >= 0.7 && prefs.constraints.instrumentalFriendly) {
    parts.push('instrumental arrangement');
  }

  parts.push(`${Math.round(track.tempoBpm)} BPM · ${Math.round(musSim * 100)}% musical fit`);

  if (prefs.constraints.avoidExcessiveSadness && track.gems.sadness <= 0.45) {
    parts.push('sadness restrained');
  }

  return `${parts[0]}; ${parts.slice(1).join(', ')}.`;
}

function countMissingFeatures(track: CandidateTrack): number {
  let missing = 0;
  if (!track.language) missing++;
  if (!track.artistCountry) missing++;
  if (track.releaseYear === null) missing++;
  if (!track.isrc) missing++;
  if (track.lyricalVector === null) missing++;
  if (track.tags.length === 0) missing++;
  return missing;
}

export function rankCandidatesWithTrace(opts: {
  candidates: CandidateTrack[];
  preferences: PreferenceVectors;
  referenceTrackId?: string | null;
  referenceArtistId?: string | null;
  weights?: Partial<ScoringWeights>;
}): { ranked: ScoredCandidate[]; rejected: RejectedCandidate[] } {
  const w: ScoringWeights = {
    emotional: opts.weights?.emotional ?? DEFAULT_CALIBRATED_WEIGHTS.emotional,
    musical: opts.weights?.musical ?? DEFAULT_CALIBRATED_WEIGHTS.musical,
    genre: opts.weights?.genre ?? DEFAULT_CALIBRATED_WEIGHTS.genre,
    lyrical: opts.weights?.lyrical ?? DEFAULT_CALIBRATED_WEIGHTS.lyrical,
    discovery: opts.weights?.discovery ?? DEFAULT_CALIBRATED_WEIGHTS.discovery,
  };

  const hasGenrePrefs = opts.preferences.genrePreferences.length > 0;
  const targetGenres = new Set(opts.preferences.genrePreferences.map((g) => g.toLowerCase()));
  const langSet = new Set((opts.preferences.languagePreferences ?? []).map((l) => l.toLowerCase()));
  const countrySet = new Set((opts.preferences.countryPreferences ?? []).map((c) => c.toUpperCase()));
  const eraDecade = opts.preferences.eraDecade ?? null;
  const hasCulturalOrEraPrefs = langSet.size > 0 || countrySet.size > 0 || eraDecade !== null;
  const results: ScoredCandidate[] = [];
  const rejected: RejectedCandidate[] = [];

  for (let idx = 0; idx < opts.candidates.length; idx++) {
    const track = opts.candidates[idx];
    const initialRank = idx + 1;
    const missingFeatureCount = countMissingFeatures(track);

    // Hard negative constraints (applied ONLY when explicitly requested).
    if (
      opts.preferences.constraints.maxSadness !== null &&
      track.gems.sadness > opts.preferences.constraints.maxSadness
    ) {
      rejected.push({
        track,
        initialRank,
        rejectionReason: `exceeds_max_sadness (${track.gems.sadness.toFixed(2)} > ${opts.preferences.constraints.maxSadness.toFixed(2)})`,
        missingFeatureCount,
      });
      continue;
    }
    if (
      opts.preferences.constraints.maxTempoBpm !== null &&
      track.tempoBpm > opts.preferences.constraints.maxTempoBpm
    ) {
      rejected.push({
        track,
        initialRank,
        rejectionReason: `exceeds_max_tempo_bpm (${Math.round(track.tempoBpm)} > ${opts.preferences.constraints.maxTempoBpm})`,
        missingFeatureCount,
      });
      continue;
    }

    const emotional = weightedCalibratedSimilarity(
      opts.preferences.emotionVector,
      track.emotionVector,
      opts.preferences.emotionWeights
    );
    const musical = weightedCalibratedSimilarity(
      opts.preferences.musicalVector,
      track.musicalVector,
      opts.preferences.musicalWeights
    );

    const matchedGenres = hasGenrePrefs
      ? track.tags
          .filter((t) => targetGenres.has(t.tag.toLowerCase()))
          .map((t) => t.tag.toLowerCase())
      : [];
    const uniqueGenreMatches = [...new Set(matchedGenres)];
    const genreSim = hasGenrePrefs
      ? Math.min(1, uniqueGenreMatches.length / Math.min(2, targetGenres.size))
      : null;

    const hasLyrical =
      opts.preferences.lyricalVector !== null &&
      track.lyricalVector !== null &&
      opts.preferences.lyricalVector.length === track.lyricalVector.length;
    const lyrical = hasLyrical
      ? cosineSimilarity(opts.preferences.lyricalVector!, track.lyricalVector!)
      : null;

    let culturalScore: number | null = null;
    let languageRegionMatch: number | null = null;
    let eraMatch: number | null = null;
    if (hasCulturalOrEraPrefs) {
      let checks = 0;
      let hits = 0;
      let lrChecks = 0;
      let lrHits = 0;
      if (langSet.size > 0) {
        checks += 1;
        lrChecks += 1;
        if (track.language && langSet.has(track.language.toLowerCase())) {
          hits += 1;
          lrHits += 1;
        }
      }
      if (countrySet.size > 0) {
        checks += 1;
        lrChecks += 1;
        if (track.artistCountry && countrySet.has(track.artistCountry.toUpperCase())) {
          hits += 1;
          lrHits += 1;
        }
      }
      if (lrChecks > 0) {
        languageRegionMatch = Number((lrHits / lrChecks).toFixed(4));
      }
      if (eraDecade !== null) {
        checks += 1;
        let eScore = 0;
        if (track.releaseYear !== null) {
          if (track.releaseYear >= eraDecade - 2 && track.releaseYear <= eraDecade + 11) {
            eScore = 1;
          } else if (Math.abs(track.releaseYear - (eraDecade + 5)) <= 16) {
            eScore = 0.35;
          }
        }
        hits += eScore;
        eraMatch = Number(eScore.toFixed(4));
      }
      culturalScore = checks > 0 ? hits / checks : null;
    }

    // Controlled discovery value: neutral across data sources (no dev-seed bias).
    const isRefTrack = opts.referenceTrackId && track.id === opts.referenceTrackId;
    const isSameArtist = opts.referenceArtistId && track.artistId === opts.referenceArtistId;
    let discovery = isRefTrack ? 0.5 : isSameArtist ? 0.35 : 0.72;
    if (!isSameArtist && emotional >= 0.75 && musical >= 0.7) {
      discovery = Math.min(1, discovery + 0.14);
    }

    // Renormalize weights cleanly across active modalities so scores stay calibrated in [0..1].
    const culturalWeight = culturalScore !== null ? 0.24 : 0;
    const totalWeight =
      w.emotional +
      w.musical +
      (hasGenrePrefs ? w.genre : 0) +
      culturalWeight +
      (hasLyrical ? w.lyrical : 0) +
      w.discovery;

    const weighted =
      (w.emotional * emotional +
        w.musical * musical +
        (hasGenrePrefs ? w.genre * (genreSim ?? 0) : 0) +
        (culturalScore !== null ? culturalWeight * culturalScore : 0) +
        (hasLyrical ? w.lyrical * (lyrical ?? 0) : 0) +
        w.discovery * discovery) /
      Math.max(totalWeight, 0.0001);

    let constraintPenalty = 0;
    if (opts.preferences.constraints.avoidAggressiveVocals && track.musicIntense > 0.6) {
      constraintPenalty += 0.15;
    }
    if (opts.preferences.constraints.instrumentalFriendly && track.instrumentalness >= 0.65) {
      constraintPenalty -= 0.04;
    }

    const finalScore = Math.max(0, Math.min(1, Number((weighted - constraintPenalty).toFixed(4))));

    results.push({
      track,
      score: finalScore,
      initialRank,
      breakdown: {
        emotional: Number(emotional.toFixed(4)),
        musical: Number(musical.toFixed(4)),
        genre: genreSim !== null ? Number(genreSim.toFixed(4)) : null,
        languageRegionMatch,
        eraMatch,
        lyrical: lyrical !== null ? Number(lyrical.toFixed(4)) : null,
        discovery: Number(discovery.toFixed(4)),
        constraintPenalty: Number(constraintPenalty.toFixed(4)),
        missingFeatureCount,
      },
      matchReason: isRefTrack
        ? 'Reference anchor recording for this listening sequence.'
        : buildMatchReason(track, opts.preferences, emotional, musical, uniqueGenreMatches),
    });
  }

  return {
    ranked: results.sort((a, b) => b.score - a.score),
    rejected,
  };
}

export function rankCandidates(opts: {
  candidates: CandidateTrack[];
  preferences: PreferenceVectors;
  referenceTrackId?: string | null;
  referenceArtistId?: string | null;
  weights?: Partial<ScoringWeights>;
}): ScoredCandidate[] {
  return rankCandidatesWithTrace(opts).ranked;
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
