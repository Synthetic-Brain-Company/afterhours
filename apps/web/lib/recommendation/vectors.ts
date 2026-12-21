import { GEMS_DIMENSIONS, type MoodRegulationMode } from '@afterhours/shared';
import type { PreferenceProfile } from '@/lib/ai/schemas';

export interface CandidateTrack {
  id: string;
  title: string;
  normalizedTitle: string;
  versionTag: string;
  artistId: string;
  artist: string;
  album: string;
  releaseYear: number | null;
  durationMs: number | null;
  isrc: string | null;
  musicbrainzRecordingId?: string | null;
  language?: string | null;
  artistCountry?: string | null;
  spotifyTrackId: string | null;
  spotifyUrl: string | null;
  dataLicense: string;
  source: string;
  labelStatus: string;
  confidence: number;
  tempoBpm: number;
  energy: number;
  acousticness: number;
  instrumentalness: number;
  danceability: number;
  loudnessDb: number;
  rhythmicRegularity: number;
  musicalComplexity: number;
  vocalIntimacy: number;
  timbreBrightness: number;
  musicMellow: number;
  musicUnpretentious: number;
  musicSophisticated: number;
  musicIntense: number;
  musicContemporary: number;
  valence: number;
  arousal: number;
  gems: Record<(typeof GEMS_DIMENSIONS)[number], number>;
  emotionVector: number[]; // 11-d
  musicalVector: number[]; // 16-d
  lyricalVector: number[] | null; // optional 384-d
  tags: Array<{ tag: string; category: string; weight: number }>;
}

export interface PreferenceVectors {
  emotionVector: number[]; // 11-d [valence, arousal, ...GEMS-9]
  emotionWeights: number[]; // 11-d per-axis importance weights
  musicalVector: number[]; // 16-d
  musicalWeights: number[]; // 16-d per-axis importance weights
  genrePreferences: string[];
  languagePreferences: string[];
  countryPreferences: string[];
  eraDecade: number | null;
  lyricalVector: number[] | null;
  regulationMode: MoodRegulationMode;
  constraints: {
    avoidExcessiveSadness: boolean;
    avoidHighTempoPeaks: boolean;
    avoidAggressiveVocals: boolean;
    instrumentalFriendly: boolean;
    maxSadness: number | null;
    maxTempoBpm: number | null;
  };
}

const TAG_EMOTION_PRIORS: Record<string, Partial<Record<string, number>>> = {
  nostalgia: { nostalgia: 0.9, tenderness: 0.72, valence: 0.46, arousal: 0.34 },
  dreamy: { wonder: 0.84, peacefulness: 0.74, transcendence: 0.72, arousal: 0.28 },
  intimate: { tenderness: 0.88, peacefulness: 0.72, nostalgia: 0.68, arousal: 0.26 },
  tenderness: { tenderness: 0.9, peacefulness: 0.76, valence: 0.56, arousal: 0.28 },
  peacefulness: { peacefulness: 0.94, tension: 0.08, arousal: 0.2, valence: 0.58 },
  wonder: { wonder: 0.9, transcendence: 0.76, valence: 0.58, arousal: 0.42 },
  sadness: { sadness: 0.86, valence: 0.22, arousal: 0.22 },
  joyful_activation: { joyful_activation: 0.9, valence: 0.78, arousal: 0.72 },
  tension: { tension: 0.86, power: 0.72, arousal: 0.78, valence: 0.3 },
};

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, Number(value.toFixed(4))));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return Math.max(0, Math.min(1, dot / (Math.sqrt(normA) * Math.sqrt(normB))));
}

export function normalizedEuclideanSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let sumSq = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sumSq += d * d;
  }
  return Math.max(0, Math.min(1, 1 - Math.sqrt(sumSq / a.length)));
}

/**
 * Weighted calibrated distance blending L1 and squared error so large mismatches
 * on explicitly requested axes (energy, acousticness, intensity, sadness) are
 * penalized cleanly without positive-orthant cosine compression.
 */
export function weightedCalibratedSimilarity(
  target: number[],
  candidate: number[],
  weights: number[]
): number {
  if (target.length === 0 || target.length !== candidate.length) return 0;
  let weightedDist = 0;
  let weightSum = 0;
  for (let i = 0; i < target.length; i++) {
    const w = weights[i] ?? 0;
    if (w <= 0) continue;
    const d = Math.abs(target[i] - candidate[i]);
    weightedDist += w * (0.6 * d + 0.4 * d * d);
    weightSum += w;
  }
  if (weightSum === 0) return 0.5;
  return Math.max(0, Math.min(1, 1 - weightedDist / weightSum));
}

export function buildPreferenceVectors(opts: {
  moodTags: string[];
  regulationMode: MoodRegulationMode;
  constraints: {
    avoidExcessiveSadness: boolean;
    avoidHighTempoPeaks: boolean;
    instrumentalFriendly: boolean;
  };
  profile?: PreferenceProfile | null;
  referenceTrack?: CandidateTrack | null;
}): PreferenceVectors {
  const avoidExcessiveSadness =
    opts.constraints.avoidExcessiveSadness ||
    Boolean(opts.profile?.constraints.avoid_excessive_sadness);
  const avoidHighTempoPeaks =
    opts.constraints.avoidHighTempoPeaks ||
    Boolean(opts.profile?.constraints.avoid_high_tempo_peaks);
  const avoidAggressiveVocals = Boolean(opts.profile?.constraints.avoid_aggressive_vocals);
  const instrumentalFriendly =
    opts.constraints.instrumentalFriendly ||
    Boolean(opts.profile?.constraints.instrumental_friendly);

  const hasRef = Boolean(opts.referenceTrack);
  const refEmo = opts.referenceTrack?.emotionVector;

  // Emotion vector (11-d): [valence, arousal, ...GEMS-9].
  // When no reference track is resolved, start strictly neutral (0.5 / 0.35), never folk-biased.
  let valence = refEmo ? refEmo[0] : 0.5;
  let arousal = refEmo ? refEmo[1] : 0.5;
  const gems: Record<string, number> = {};
  GEMS_DIMENSIONS.forEach((dim, i) => {
    gems[dim] = refEmo ? refEmo[i + 2] : 0.35;
  });

  // Track which axes were explicitly expressed so ranking weights focus on them.
  const eWeights = hasRef
    ? [1.5, 1.5, 1.2, 1.0, 1.4, 1.6, 1.3, 1.0, 1.0, 1.0, 1.2]
    : [1.0, 1.0, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3];

  for (const tag of opts.moodTags) {
    const prior = TAG_EMOTION_PRIORS[tag];
    if (!prior) continue;
    if (typeof prior.valence === 'number') {
      valence = hasRef ? 0.6 * valence + 0.4 * prior.valence : prior.valence;
      eWeights[0] = Math.max(eWeights[0], 1.6);
    }
    if (typeof prior.arousal === 'number') {
      arousal = hasRef ? 0.6 * arousal + 0.4 * prior.arousal : prior.arousal;
      eWeights[1] = Math.max(eWeights[1], 1.8);
    }
    GEMS_DIMENSIONS.forEach((dim, i) => {
      const target = prior[dim];
      if (typeof target === 'number') {
        gems[dim] = hasRef ? 0.45 * gems[dim] + 0.55 * target : target;
        eWeights[i + 2] = Math.max(eWeights[i + 2], 2.0);
      }
    });
  }

  const aiEmo = opts.profile?.desired_emotions;
  // When a reference track is resolved and the user only asked for "similar to <song>"
  // without naming specific moods, keep the reference track's real emotion vector intact.
  const hasExplicitEmotionScores = Boolean(
    aiEmo &&
      GEMS_DIMENSIONS.some((d) => {
        const v = aiEmo[d];
        return typeof v === 'number' && Math.abs(v - 0.28) > 0.01;
      })
  );
  if (aiEmo && (!hasRef || hasExplicitEmotionScores)) {
    if (typeof aiEmo.valence === 'number') {
      valence = hasRef ? 0.35 * valence + 0.65 * aiEmo.valence : aiEmo.valence;
      eWeights[0] = Math.max(eWeights[0], 1.6 + Math.abs(aiEmo.valence - 0.5) * 1.6);
    }
    if (typeof aiEmo.arousal === 'number') {
      arousal = hasRef ? 0.35 * arousal + 0.65 * aiEmo.arousal : aiEmo.arousal;
      eWeights[1] = Math.max(eWeights[1], 1.6 + Math.abs(aiEmo.arousal - 0.5) * 2.0);
    }
    GEMS_DIMENSIONS.forEach((dim, i) => {
      const val = aiEmo[dim];
      if (typeof val === 'number') {
        gems[dim] = hasRef ? 0.3 * gems[dim] + 0.7 * val : val;
        if (val >= 0.55) {
          eWeights[i + 2] = Math.max(eWeights[i + 2], 1.2 + (val - 0.5) * 3.0);
        } else if (val <= 0.2) {
          eWeights[i + 2] = Math.max(eWeights[i + 2], 0.9);
        }
      }
    });
  }

  if (avoidExcessiveSadness) {
    gems.sadness = Math.min(gems.sadness, 0.38);
    valence = Math.max(valence, 0.44);
    eWeights[10] = Math.max(eWeights[10], 2.0); // sadness axis index = 2 + 8 = 10
  }

  const emotionVector = [
    clamp01(valence),
    clamp01(arousal),
    ...GEMS_DIMENSIONS.map((dim) => clamp01(gems[dim])),
  ];

  // Musical vector (16-d):
  // [0:normTempo, 1:energy, 2:acoustic, 3:instr, 4:dance, 5:normLoud,
  //  6:rhythmReg, 7:complex, 8:vocalIntim, 9:bright, 10:mellow, 11:unpret,
  //  12:soph, 13:intense, 14:contemp, 15:normYear]
  const mp = opts.profile?.musical_preferences ?? {};
  const genreHints = (opts.profile?.genre_hints ?? []).map((g) => g.toLowerCase());
  const isMetalOrRock = genreHints.some((g) => ['metal', 'hard rock', 'punk', 'rock', 'indie rock'].includes(g));
  const isElectronic = genreHints.some((g) => ['electronic', 'dance', 'trip hop', 'techno', 'house'].includes(g));
  const isAmbient = genreHints.some((g) => ['ambient', 'chillout', 'downtempo'].includes(g));
  const isPianoOrClassical = genreHints.some((g) => ['piano', 'classical', 'modern classical'].includes(g));
  const isFolkOrAcoustic = genreHints.some((g) => ['folk', 'indie folk', 'acoustic', 'singer-songwriter'].includes(g));

  // Derive neutral-or-preference-driven 16-d musical vector (ZERO hardcoded acoustic-folk bias!).
  const derivedEnergy = clamp01(
    mp.energy ?? (0.55 * arousal + 0.25 * gems.power + 0.2 * gems.joyful_activation - 0.15 * gems.peacefulness + 0.1)
  );
  const derivedTempo = clamp01(
    mp.fast_tempo !== undefined
      ? 0.45 + 0.38 * mp.fast_tempo
      : mp.slow_tempo !== undefined
      ? 0.5 - 0.32 * mp.slow_tempo
      : 0.25 + 0.5 * derivedEnergy
  );
  const derivedIntense = clamp01(
    mp.intense ??
      (isMetalOrRock ? Math.max(0.65, arousal * 0.95) : 0.45 * gems.power + 0.35 * gems.tension + 0.2 * derivedEnergy)
  );
  const derivedContemp = clamp01(
    mp.electronic ?? (isElectronic ? 0.92 : isMetalOrRock ? 0.58 : isFolkOrAcoustic || isPianoOrClassical ? 0.2 : 0.48)
  );
  const derivedAcoustic = clamp01(
    mp.acoustic ??
      (isElectronic || isMetalOrRock
        ? 0.06
        : isFolkOrAcoustic || isPianoOrClassical
        ? 0.86
        : derivedEnergy >= 0.72
        ? 0.12
        : 0.5)
  );
  const derivedInstrumental = clamp01(
    mp.instrumental ??
      (instrumentalFriendly || isAmbient
        ? 0.9
        : isPianoOrClassical
        ? 0.82
        : 0.4)
  );
  const derivedMellow = clamp01(
    1 - 0.6 * derivedEnergy - 0.4 * derivedIntense + 0.25 * (gems.peacefulness - 0.4)
  );
  const derivedLoudness = clamp01(0.32 + 0.58 * derivedEnergy);
  const derivedDance = clamp01(
    mp.danceable ?? (isElectronic ? 0.82 : isAmbient || isPianoOrClassical ? 0.2 : 0.48)
  );
  const derivedVocalIntim = clamp01(
    mp.intimate_vocals ?? (derivedInstrumental >= 0.75 ? 0.08 : derivedAcoustic >= 0.7 && derivedEnergy <= 0.4 ? 0.68 : 0.25)
  );
  const derivedBright = clamp01(0.35 + 0.35 * valence + 0.2 * derivedEnergy);
  const derivedSoph = clamp01(isPianoOrClassical || isAmbient ? 0.8 : 0.55);
  const derivedUnpret = clamp01(isFolkOrAcoustic ? 0.75 : isElectronic ? 0.22 : 0.45);
  const derivedRhythmReg = clamp01(isElectronic ? 0.84 : isAmbient ? 0.38 : 0.56);
  const derivedComplex = clamp01(isPianoOrClassical ? 0.72 : 0.56);

  const mus = opts.referenceTrack?.musicalVector
    ? [...opts.referenceTrack.musicalVector]
    : [
        derivedTempo,
        derivedEnergy,
        derivedAcoustic,
        derivedInstrumental,
        derivedDance,
        derivedLoudness,
        derivedRhythmReg,
        derivedComplex,
        derivedVocalIntim,
        derivedBright,
        derivedMellow,
        derivedUnpret,
        derivedSoph,
        derivedIntense,
        derivedContemp,
        0.7,
      ];

  const mWeights = hasRef
    ? [1.2, 1.4, 1.8, 0.9, 0.6, 0.6, 0.4, 0.5, 1.2, 0.7, 1.4, 0.6, 0.5, 1.0, 1.0, 0.2]
    : [
        mp.fast_tempo !== undefined || mp.slow_tempo !== undefined ? 1.8 : 0.9, // 0 tempo
        2.2, // 1 energy
        mp.acoustic !== undefined || isMetalOrRock || isElectronic || isFolkOrAcoustic || isPianoOrClassical ? 2.2 : 0.7, // 2 acoustic
        mp.instrumental !== undefined || instrumentalFriendly || isAmbient || isPianoOrClassical ? 2.2 : 0.4, // 3 instr
        mp.danceable !== undefined || isElectronic ? 1.6 : 0.4, // 4 dance
        0.6, // 5 loud
        0.4, // 6 rhythmReg
        0.3, // 7 complex
        mp.intimate_vocals !== undefined ? 1.6 : 0.4, // 8 vocalIntim (kept low when unrequested to avoid dev-seed bias!)
        0.5, // 9 bright
        1.4, // 10 mellow
        0.3, // 11 unpret
        isPianoOrClassical ? 1.0 : 0.3, // 12 soph
        mp.intense !== undefined || isMetalOrRock ? 2.4 : 0.9, // 13 intense
        mp.electronic !== undefined || isElectronic ? 2.4 : 0.8, // 14 contemp
        0.1, // 15 year
      ];

  if (hasRef) {
    if (mp.acoustic !== undefined) { mus[2] = 0.35 * mus[2] + 0.65 * mp.acoustic; mWeights[2] = 2.2; }
    if (mp.instrumental !== undefined) { mus[3] = 0.35 * mus[3] + 0.65 * mp.instrumental; mWeights[3] = 2.0; }
    if (mp.slow_tempo !== undefined) { mus[0] = 0.4 * mus[0] + 0.6 * (0.5 - 0.3 * mp.slow_tempo); mWeights[0] = 1.6; }
    if (mp.fast_tempo !== undefined) { mus[0] = 0.4 * mus[0] + 0.6 * (0.5 + 0.35 * mp.fast_tempo); mWeights[0] = 1.8; }
    if (mp.intimate_vocals !== undefined) { mus[8] = 0.35 * mus[8] + 0.65 * mp.intimate_vocals; mWeights[8] = 1.8; }
    if (mp.warm_timbre !== undefined) { mus[9] = 0.4 * mus[9] + 0.6 * (0.35 + (1 - mp.warm_timbre) * 0.25); }
    if (mp.dreamy !== undefined) { mus[10] = 0.4 * mus[10] + 0.6 * mp.dreamy; }
    if (mp.electronic !== undefined) { mus[14] = 0.35 * mus[14] + 0.65 * mp.electronic; mWeights[14] = 2.2; }
    if (mp.intense !== undefined) { mus[13] = 0.35 * mus[13] + 0.65 * mp.intense; mWeights[13] = 2.2; }
  }

  if (instrumentalFriendly) {
    mus[3] = Math.max(mus[3], 0.72);
    mWeights[3] = Math.max(mWeights[3], 2.0);
  }
  if (avoidHighTempoPeaks) {
    mus[0] = Math.min(mus[0], 0.42);
  }

  const genreSet = new Set<string>(genreHints);
  for (const t of opts.referenceTrack?.tags ?? []) {
    if (t.category === 'genre') genreSet.add(t.tag.toLowerCase());
  }

  const languagePreferences = [
    ...new Set((opts.profile?.language_hints ?? []).map((l) => l.toLowerCase())),
  ];
  const countryPreferences = [
    ...new Set((opts.profile?.country_hints ?? []).map((c) => c.toUpperCase())),
  ];
  const eraDecade = opts.profile?.era_decade ?? null;
  if (eraDecade !== null) {
    mus[15] = clamp01((eraDecade + 5 - 1950) / 80);
    mWeights[15] = 1.4;
  }

  return {
    emotionVector,
    emotionWeights: eWeights,
    musicalVector: mus.map(clamp01),
    musicalWeights: mWeights,
    genrePreferences: [...genreSet],
    languagePreferences,
    countryPreferences,
    eraDecade,
    lyricalVector: opts.referenceTrack?.lyricalVector ?? null,
    regulationMode: opts.profile?.mood_regulation_mode ?? opts.regulationMode,
    constraints: {
      avoidExcessiveSadness,
      avoidHighTempoPeaks,
      avoidAggressiveVocals,
      instrumentalFriendly,
      maxSadness: avoidExcessiveSadness ? 0.52 : null,
      maxTempoBpm: avoidHighTempoPeaks ? 110 : null,
    },
  };
}
