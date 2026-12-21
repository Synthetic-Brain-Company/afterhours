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
  musicalVector: number[]; // 16-d
  genrePreferences: string[];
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
  nostalgia: { nostalgia: 0.9, tenderness: 0.72, valence: 0.44, arousal: 0.34 },
  dreamy: { wonder: 0.8, peacefulness: 0.74, transcendence: 0.68, arousal: 0.3 },
  intimate: { tenderness: 0.86, peacefulness: 0.72, nostalgia: 0.72, arousal: 0.28 },
  tenderness: { tenderness: 0.9, peacefulness: 0.76, valence: 0.52, arousal: 0.3 },
  peacefulness: { peacefulness: 0.92, tension: 0.08, arousal: 0.24, valence: 0.58 },
  wonder: { wonder: 0.9, transcendence: 0.74, valence: 0.58, arousal: 0.44 },
  sadness: { sadness: 0.78, valence: 0.28, arousal: 0.28 },
  joyful_activation: { joyful_activation: 0.86, valence: 0.76, arousal: 0.66 },
  tension: { tension: 0.82, arousal: 0.74, valence: 0.32 },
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

  // Neutral baseline emotion vector: [valence, arousal, ...GEMS-9]
  const refEmo = opts.referenceTrack?.emotionVector;
  let valence = refEmo ? refEmo[0] : 0.48;
  let arousal = refEmo ? refEmo[1] : 0.36;
  const gems: Record<string, number> = {};
  GEMS_DIMENSIONS.forEach((dim, i) => {
    gems[dim] = refEmo ? refEmo[i + 2] : 0.45;
  });

  // Blend explicit mood-tag priors.
  for (const tag of opts.moodTags) {
    const prior = TAG_EMOTION_PRIORS[tag];
    if (!prior) continue;
    if (typeof prior.valence === 'number') valence = 0.6 * valence + 0.4 * prior.valence;
    if (typeof prior.arousal === 'number') arousal = 0.6 * arousal + 0.4 * prior.arousal;
    for (const dim of GEMS_DIMENSIONS) {
      const target = prior[dim];
      if (typeof target === 'number') {
        gems[dim] = 0.45 * gems[dim] + 0.55 * target;
      }
    }
  }

  // Blend AI-extracted structured preferences when present.
  const aiEmo = opts.profile?.desired_emotions;
  if (aiEmo) {
    if (typeof aiEmo.valence === 'number') valence = 0.35 * valence + 0.65 * aiEmo.valence;
    if (typeof aiEmo.arousal === 'number') arousal = 0.35 * arousal + 0.65 * aiEmo.arousal;
    for (const dim of GEMS_DIMENSIONS) {
      const val = aiEmo[dim];
      if (typeof val === 'number') {
        gems[dim] = 0.3 * gems[dim] + 0.7 * val;
      }
    }
  }

  if (avoidExcessiveSadness) {
    gems.sadness = Math.min(gems.sadness, 0.42);
    valence = Math.max(valence, 0.38);
  }

  const emotionVector = [
    clamp01(valence),
    clamp01(arousal),
    ...GEMS_DIMENSIONS.map((dim) => clamp01(gems[dim])),
  ];

  // Musical vector (16-d): anchor on reference track when resolved, else acoustic-leaning neutral.
  const refMus = opts.referenceTrack?.musicalVector ?? [
    0.26, // normTempo (~82 BPM)
    0.34, // energy
    0.78, // acousticness
    instrumentalFriendly ? 0.65 : 0.12, // instrumentalness
    0.44, // danceability
    0.6, // normLoudness
    0.58, // rhythmicRegularity
    0.56, // musicalComplexity
    instrumentalFriendly ? 0.35 : 0.84, // vocalIntimacy
    0.46, // timbreBrightness
    0.82, // music_mellow
    0.68, // music_unpretentious
    0.62, // music_sophisticated
    0.16, // music_intense
    0.28, // music_contemporary
    0.8, // normYear
  ];

  const mus = [...refMus];
  const mp = opts.profile?.musical_preferences;
  if (mp) {
    if (typeof mp.acoustic === 'number') mus[2] = 0.35 * mus[2] + 0.65 * mp.acoustic;
    if (typeof mp.instrumental === 'number') mus[3] = 0.35 * mus[3] + 0.65 * mp.instrumental;
    if (typeof mp.slow_tempo === 'number') mus[0] = 0.4 * mus[0] + 0.6 * (1 - mp.slow_tempo * 0.7);
    if (typeof mp.intimate_vocals === 'number') mus[8] = 0.35 * mus[8] + 0.65 * mp.intimate_vocals;
    if (typeof mp.warm_timbre === 'number') mus[9] = 0.4 * mus[9] + 0.6 * (0.35 + (1 - mp.warm_timbre) * 0.3);
    if (typeof mp.dreamy === 'number') mus[10] = 0.4 * mus[10] + 0.6 * mp.dreamy;
  }
  if (instrumentalFriendly) {
    mus[3] = Math.max(mus[3], 0.45);
  }
  if (avoidHighTempoPeaks) {
    mus[0] = Math.min(mus[0], 0.42); // <= ~107 BPM normalized
  }

  const genreSet = new Set<string>();
  for (const t of opts.referenceTrack?.tags ?? []) {
    if (t.category === 'genre') genreSet.add(t.tag.toLowerCase());
  }

  return {
    emotionVector,
    musicalVector: mus.map(clamp01),
    genrePreferences: [...genreSet],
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
