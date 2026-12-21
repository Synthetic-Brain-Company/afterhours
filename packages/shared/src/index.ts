export const GEMS_DIMENSIONS = [
  'wonder',
  'transcendence',
  'tenderness',
  'nostalgia',
  'peacefulness',
  'power',
  'joyful_activation',
  'tension',
  'sadness',
] as const;

export type GemsDimension = (typeof GEMS_DIMENSIONS)[number];

export const MUSIC_MODEL_DIMENSIONS = [
  'mellow',
  'unpretentious',
  'sophisticated',
  'intense',
  'contemporary',
] as const;

export type MusicModelDimension = (typeof MUSIC_MODEL_DIMENSIONS)[number];

export const MOOD_REGULATION_MODES = [
  'match',
  'change',
  'maintain',
  'process',
] as const;

export type MoodRegulationMode = (typeof MOOD_REGULATION_MODES)[number];

export const DEFAULT_SCORING_WEIGHTS = {
  emotional: 0.35,
  musical: 0.3,
  lyrical: 0.2,
  discovery: 0.15,
} as const;

export const MAX_PROMPT_LENGTH = 500;

export interface EmotionVector {
  valence: number;
  arousal: number;
  gems: Record<GemsDimension, number>;
}

export interface DiscoveryRequestDraft {
  prompt: string;
  moodTags: string[];
  regulationMode: MoodRegulationMode;
  constraints: {
    avoidExcessiveSadness: boolean;
    avoidHighTempoPeaks: boolean;
    instrumentalFriendly: boolean;
  };
  promptStorageConsent?: boolean;
}

export interface PreviewTrack {
  id: string;
  position: number;
  title: string;
  artist: string;
  album: string;
  releaseYear: number;
  durationLabel: string;
  tempoBpm: number;
  valence: number;
  arousal: number;
  nostalgia: number;
  tenderness: number;
  peacefulness: number;
  sadness: number;
  acousticness: number;
  vocalCharacter: string;
  transitionNote: string;
  matchReason: string;
  spotifySearchUrl: string;
  dominantGems: GemsDimension[];
}

export interface DiscoveryPreviewResult {
  isPreview: true;
  referenceTrack: {
    title: string;
    artist: string;
    note: string;
  };
  regulationMode: MoodRegulationMode;
  targetEmotions: Array<{ label: string; key: string; value: number }>;
  constraintsActive: string[];
  circumplex: {
    valence: number;
    arousal: number;
  };
  tracks: PreviewTrack[];
  spotifyStatus: 'unavailable_no_premium';
  spotifyMessage: string;
}
