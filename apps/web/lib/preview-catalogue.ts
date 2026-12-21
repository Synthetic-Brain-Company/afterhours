import type {
  DiscoveryPreviewResult,
  DiscoveryRequestDraft,
  MoodRegulationMode,
  PreviewTrack,
} from '@afterhours/shared';

export const MOOD_TAG_OPTIONS = [
  { id: 'nostalgia', label: 'Nostalgic' },
  { id: 'dreamy', label: 'Dreamy' },
  { id: 'intimate', label: 'Intimate' },
  { id: 'tenderness', label: 'Tender' },
  { id: 'peacefulness', label: 'Peaceful' },
  { id: 'wonder', label: 'Wonder' },
  { id: 'sadness', label: 'Melancholic' },
  { id: 'joyful_activation', label: 'Warm lift' },
  { id: 'tension', label: 'Restless' },
] as const;

export const REGULATION_MODE_META: Record<
  MoodRegulationMode,
  { label: string; description: string }
> = {
  match: {
    label: 'Match',
    description: 'Mirror the expressed mood and stay close in valence and arousal.',
  },
  maintain: {
    label: 'Maintain',
    description: 'Hold a steady emotional room without drifting into extremes.',
  },
  change: {
    label: 'Change',
    description: 'Begin near the reference mood and shift valence gradually upward.',
  },
  process: {
    label: 'Process',
    description: 'Leave room for melancholic texture while keeping tension low.',
  },
};

export const EXAMPLE_PROMPTS: Array<{
  id: string;
  label: string;
  prompt: string;
  moodTags: string[];
  regulationMode: MoodRegulationMode;
  constraints: DiscoveryRequestDraft['constraints'];
}> = [
  {
    id: 'long-blue-light',
    label: 'Long Blue Light',
    prompt:
      "I'm listening to Long Blue Light by Leif Vollebekk. I love its nostalgic, dreamy and melancholic atmosphere. Find me more songs like this, but not too depressing.",
    moodTags: ['nostalgia', 'dreamy', 'intimate', 'tenderness', 'sadness'],
    regulationMode: 'maintain',
    constraints: {
      avoidExcessiveSadness: true,
      avoidHighTempoPeaks: true,
      instrumentalFriendly: false,
    },
  },
  {
    id: 'midnight-rain',
    label: 'Rainy night drive',
    prompt:
      'Late drive after rain. I want warm, spacious vocals, soft keys, and gentle momentum that slowly lifts the mood.',
    moodTags: ['wonder', 'peacefulness', 'dreamy'],
    regulationMode: 'change',
    constraints: {
      avoidExcessiveSadness: true,
      avoidHighTempoPeaks: true,
      instrumentalFriendly: true,
    },
  },
  {
    id: 'quiet-morning',
    label: 'Quiet morning acoustic',
    prompt:
      'Acoustic guitar, close-mic voices, unhurried tempo. Peaceful and tender without turning sleepy or overly somber.',
    moodTags: ['peacefulness', 'tenderness', 'intimate'],
    regulationMode: 'match',
    constraints: {
      avoidExcessiveSadness: true,
      avoidHighTempoPeaks: true,
      instrumentalFriendly: false,
    },
  },
];

function spotifySearchUrl(artist: string, title: string): string {
  const query = encodeURIComponent(`${title} ${artist}`);
  return `https://open.spotify.com/search/${query}`;
}

/**
 * Phase 2 UI preview catalogue.
 * Real recordings with illustrative feature profiles solely for testing the
 * interface layout before Phase 4 (database/audio pipeline) and Phase 5
 * (pgvector recommendation engine) connect live.
 */
const BASE_TRACKS: Array<Omit<PreviewTrack, 'position' | 'spotifySearchUrl'>> = [
  {
    id: 'trk-long-blue-light',
    title: 'Long Blue Light',
    artist: 'Leif Vollebekk',
    album: 'New Ways',
    releaseYear: 2019,
    durationLabel: '3:51',
    tempoBpm: 76,
    valence: 0.41,
    arousal: 0.34,
    nostalgia: 0.91,
    tenderness: 0.84,
    peacefulness: 0.72,
    sadness: 0.44,
    acousticness: 0.82,
    vocalCharacter: 'Close, breathy baritone',
    transitionNote: 'Anchor recording for the opening emotional position.',
    matchReason: 'Sets the nostalgic, spacious guitar-and-organ texture.',
    dominantGems: ['nostalgia', 'tenderness', 'peacefulness'],
  },
  {
    id: 'trk-elegy',
    title: 'Elegy',
    artist: 'Leif Vollebekk',
    album: 'Twin Solitude',
    releaseYear: 2017,
    durationLabel: '4:09',
    tempoBpm: 72,
    valence: 0.39,
    arousal: 0.31,
    nostalgia: 0.88,
    tenderness: 0.86,
    peacefulness: 0.74,
    sadness: 0.48,
    acousticness: 0.86,
    vocalCharacter: 'Intimate, unadorned',
    transitionNote: 'Same harmonic warmth at -4 BPM; eases into the arc.',
    matchReason: 'High tenderness and minimal production keep room for vocals.',
    dominantGems: ['nostalgia', 'tenderness'],
  },
  {
    id: 'trk-holocene',
    title: 'Holocene',
    artist: 'Bon Iver',
    album: 'Bon Iver, Bon Iver',
    releaseYear: 2011,
    durationLabel: '5:36',
    tempoBpm: 74,
    valence: 0.46,
    arousal: 0.39,
    nostalgia: 0.89,
    tenderness: 0.78,
    peacefulness: 0.69,
    sadness: 0.38,
    acousticness: 0.84,
    vocalCharacter: 'Layered falsetto, wide reverb',
    transitionNote: 'Adds gradual brass swell while capping sadness below 0.50.',
    matchReason: 'Balances wistful nostalgia with a quiet sense of wonder.',
    dominantGems: ['wonder', 'nostalgia', 'peacefulness'],
  },
  {
    id: 'trk-rivers-and-roads',
    title: 'Rivers and Roads',
    artist: 'The Head and the Heart',
    album: 'The Head and the Heart',
    releaseYear: 2011,
    durationLabel: '4:44',
    tempoBpm: 80,
    valence: 0.51,
    arousal: 0.46,
    nostalgia: 0.86,
    tenderness: 0.76,
    peacefulness: 0.58,
    sadness: 0.42,
    acousticness: 0.76,
    vocalCharacter: 'Warm group harmonies',
    transitionNote: 'Lifts valence by +0.05 without breaking the acoustic palette.',
    matchReason: 'Familiar bittersweet mood with a communal, forward pulse.',
    dominantGems: ['nostalgia', 'tenderness'],
  },
  {
    id: 'trk-sparks',
    title: 'Sparks',
    artist: 'Coldplay',
    album: 'Parachutes',
    releaseYear: 2000,
    durationLabel: '3:47',
    tempoBpm: 102,
    valence: 0.44,
    arousal: 0.28,
    nostalgia: 0.83,
    tenderness: 0.9,
    peacefulness: 0.77,
    sadness: 0.36,
    acousticness: 0.88,
    vocalCharacter: 'Soft, conversational lead',
    transitionNote: 'Drops arousal gently through hushed triple-meter guitar.',
    matchReason: 'Strong tenderness and restraint prevent emotional heaviness.',
    dominantGems: ['tenderness', 'peacefulness', 'nostalgia'],
  },
  {
    id: 'trk-mystery-of-love',
    title: 'Mystery of Love',
    artist: 'Sufjan Stevens',
    album: 'Call Me by Your Name (OST)',
    releaseYear: 2017,
    durationLabel: '4:08',
    tempoBpm: 106,
    valence: 0.58,
    arousal: 0.38,
    nostalgia: 0.84,
    tenderness: 0.85,
    peacefulness: 0.81,
    sadness: 0.29,
    acousticness: 0.91,
    vocalCharacter: 'Whispered double-track',
    transitionNote: 'Opens air and brightness while keeping acoustic intimacy.',
    matchReason: 'Pairs fingerpicked acoustic warmth with wonder and calm.',
    dominantGems: ['wonder', 'peacefulness', 'tenderness'],
  },
  {
    id: 'trk-blue-ridge-mountains',
    title: 'Blue Ridge Mountains',
    artist: 'Fleet Foxes',
    album: 'Fleet Foxes',
    releaseYear: 2008,
    durationLabel: '4:25',
    tempoBpm: 92,
    valence: 0.62,
    arousal: 0.48,
    nostalgia: 0.82,
    tenderness: 0.72,
    peacefulness: 0.75,
    sadness: 0.24,
    acousticness: 0.85,
    vocalCharacter: 'Reverb-rich choral lead',
    transitionNote: 'Lifts out of melancholy into warm, pastoral harmony.',
    matchReason: 'Preserves nostalgic depth while leaning clearly warmer.',
    dominantGems: ['wonder', 'nostalgia', 'peacefulness'],
  },
  {
    id: 'trk-bloom',
    title: 'Bloom (Bonus Track)',
    artist: 'The Paper Kites',
    album: 'Woodland',
    releaseYear: 2011,
    durationLabel: '3:30',
    tempoBpm: 88,
    valence: 0.66,
    arousal: 0.33,
    nostalgia: 0.79,
    tenderness: 0.92,
    peacefulness: 0.86,
    sadness: 0.16,
    acousticness: 0.94,
    vocalCharacter: 'Intimate, unhurried',
    transitionNote: 'Resolves the sequence calmly with low tension and high warmth.',
    matchReason: 'Soft acoustic close that avoids leaving the listener downbeat.',
    dominantGems: ['tenderness', 'peacefulness'],
  },
];

export const EPHEMERAL_SESSION_KEY = 'afterhours:phase2-draft';
export const EPHEMERAL_EXTRACTION_KEY = 'afterhours:phase3-extraction';

import type { EngineRecommendationOutput } from '@/lib/recommendation/engine';

export interface SessionExtractionPayload {
  runId?: string | null;
  feedbackToken?: string | null;
  mode: 'in_browser' | 'preview';
  provider: string | null;
  model: string | null;
  fallbackTriggered: boolean;
  message: string;
  recommendations?: Omit<EngineRecommendationOutput, 'trace'> | null;
  profile: {
    reference_track?: { title: string; artist: string | null } | null;
    desired_emotions?: Record<string, number | undefined>;
    constraints?: {
      avoid_excessive_sadness?: boolean;
      avoid_high_tempo_peaks?: boolean;
      instrumental_friendly?: boolean;
    };
    mood_regulation_mode?: MoodRegulationMode;
    summary?: string;
  } | null;
}

export function buildPreviewResult(
  draft: DiscoveryRequestDraft,
  extraction?: SessionExtractionPayload | null
): DiscoveryPreviewResult {
  const lower = draft.prompt.toLowerCase();
  const hasLeif = lower.includes('long blue light') || lower.includes('vollebekk');

  const tagSet = new Set(draft.moodTags);
  const extractedEmotions = extraction?.profile?.desired_emotions;
  const avoidSad =
    draft.constraints.avoidExcessiveSadness ||
    Boolean(extraction?.profile?.constraints?.avoid_excessive_sadness);
  const avoidFast =
    draft.constraints.avoidHighTempoPeaks ||
    Boolean(extraction?.profile?.constraints?.avoid_high_tempo_peaks);

  const pickScore = (key: string, fallback: number): number => {
    const val = extractedEmotions?.[key];
    return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  };

  const targetEmotions = [
    {
      label: 'Nostalgia',
      key: 'nostalgia',
      value: pickScore('nostalgia', tagSet.has('nostalgia') || hasLeif ? 0.9 : 0.74),
    },
    {
      label: 'Tenderness',
      key: 'tenderness',
      value: pickScore(
        'tenderness',
        tagSet.has('tenderness') || tagSet.has('intimate') ? 0.84 : 0.68
      ),
    },
    {
      label: 'Peacefulness',
      key: 'peacefulness',
      value: pickScore(
        'peacefulness',
        tagSet.has('peacefulness') || tagSet.has('dreamy') ? 0.76 : 0.62
      ),
    },
    {
      label: 'Wonder',
      key: 'wonder',
      value: pickScore('wonder', tagSet.has('wonder') || tagSet.has('dreamy') ? 0.72 : 0.56),
    },
    {
      label: 'Sadness',
      key: 'sadness',
      value: avoidSad
        ? Math.min(pickScore('sadness', 0.42), 0.5)
        : pickScore('sadness', tagSet.has('sadness') ? 0.68 : 0.35),
    },
  ];

  // Respect constraints deterministically even in preview mode
  let pool = BASE_TRACKS.filter((t) => {
    if (avoidSad && t.sadness > 0.5) return false;
    if (avoidFast && t.tempoBpm > 110) return false;
    return true;
  });

  // Enforce simple artist diversity (max 1 per artist when enough remain, except anchor)
  const seenArtists = new Set<string>();
  const diverse = pool.filter((t) => {
    if (seenArtists.has(t.artist)) return false;
    seenArtists.add(t.artist);
    return true;
  });
  pool = diverse.length >= 5 ? diverse : pool;

  // Order according to Saarikallio mood-regulation mode
  const ordered = [...pool].sort((a, b) => {
    if (draft.regulationMode === 'change') {
      return a.valence - b.valence;
    }
    if (draft.regulationMode === 'process') {
      return b.sadness - a.sadness;
    }
    if (draft.regulationMode === 'match') {
      return b.nostalgia + b.tenderness - (a.nostalgia + a.tenderness);
    }
    // maintain: keep gentle valence arc anchored near 0.41
    return Math.abs(a.arousal - 0.36) - Math.abs(b.arousal - 0.36);
  });

  const tracks: PreviewTrack[] = ordered.map((t, index) => ({
    ...t,
    position: index + 1,
    spotifySearchUrl: spotifySearchUrl(t.artist, t.title),
  }));

  const constraintsActive: string[] = [];
  if (avoidSad) constraintsActive.push('Sadness capped at 0.50');
  if (avoidFast) constraintsActive.push('Tempo peaks under 110 BPM');
  if (draft.constraints.instrumentalFriendly) {
    constraintsActive.push('Instrumental textures welcome');
  }
  if (constraintsActive.length === 0) {
    constraintsActive.push('No hard filters active');
  }

  const avgValence =
    tracks.reduce((sum, t) => sum + t.valence, 0) / Math.max(tracks.length, 1);
  const avgArousal =
    tracks.reduce((sum, t) => sum + t.arousal, 0) / Math.max(tracks.length, 1);

  const aiRef = extraction?.profile?.reference_track;

  return {
    isPreview: true,
    referenceTrack: aiRef?.title
      ? {
          title: aiRef.title,
          artist: aiRef.artist ?? 'Reference track',
          note:
            extraction?.profile?.summary ||
            `Extracted via ${extraction?.provider ?? 'AI'} (track catalogue matching joins in Phase 4).`,
        }
      : hasLeif
      ? {
          title: 'Long Blue Light',
          artist: 'Leif Vollebekk',
          note: 'Preview sequence shown. Add DATABASE_URL on the server to query live Neon pgvector matches.',
        }
      : {
          title: 'Custom mood prompt',
          artist: 'Text description',
          note:
            extraction?.message ||
            'Preview uses deterministic on-device vectors.',
        },
    regulationMode: draft.regulationMode,
    targetEmotions,
    constraintsActive,
    circumplex: {
      valence: Number(avgValence.toFixed(2)),
      arousal: Number(avgArousal.toFixed(2)),
    },
    tracks,
    spotifyStatus: 'unavailable_no_premium',
    spotifyMessage:
      'Automatic Spotify playlist creation requires an active Spotify Premium developer account (not configured in this build). Each row provides a verified Spotify search link instead.',
  };
}
