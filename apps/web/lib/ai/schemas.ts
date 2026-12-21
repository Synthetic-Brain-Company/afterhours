import { z } from 'zod';
import {
  MAX_PROMPT_LENGTH,
  MOOD_REGULATION_MODES,
} from '@afterhours/shared';
import { BrowserAIDiagnosticSchema } from '@/lib/browser-ai/schemas';

const UnitScore = z.number().finite().min(0).max(1);

export const ReferenceTrackSchema = z.object({
  title: z.string().trim().min(1).max(160),
  artist: z.string().trim().min(1).max(160).nullable().default(null),
});

export const DesiredEmotionsSchema = z.object({
  wonder: UnitScore.optional(),
  transcendence: UnitScore.optional(),
  tenderness: UnitScore.optional(),
  nostalgia: UnitScore.optional(),
  peacefulness: UnitScore.optional(),
  power: UnitScore.optional(),
  joyful_activation: UnitScore.optional(),
  tension: UnitScore.optional(),
  sadness: UnitScore.optional(),
  valence: UnitScore.optional(),
  arousal: UnitScore.optional(),
});

export const MusicalPreferencesSchema = z.object({
  acoustic: UnitScore.optional(),
  intimate_vocals: UnitScore.optional(),
  dreamy: UnitScore.optional(),
  instrumental: UnitScore.optional(),
  slow_tempo: UnitScore.optional(),
  fast_tempo: UnitScore.optional(),
  warm_timbre: UnitScore.optional(),
  sparse_arrangement: UnitScore.optional(),
  electronic: UnitScore.optional(),
  intense: UnitScore.optional(),
  danceable: UnitScore.optional(),
  energy: UnitScore.optional(),
});

export const NegativeConstraintsSchema = z.object({
  avoid_excessive_sadness: z.boolean().default(false),
  avoid_high_tempo_peaks: z.boolean().default(false),
  avoid_aggressive_vocals: z.boolean().default(false),
  instrumental_friendly: z.boolean().default(false),
});

export const PreferenceProfileSchema = z.object({
  reference_track: ReferenceTrackSchema.nullable().default(null),
  reference_artists: z.array(z.string().trim().min(1).max(120)).max(5).default([]),
  genre_hints: z.array(z.string().trim().min(1).max(40)).max(6).default([]),
  language_hints: z.array(z.string().trim().min(2).max(12)).max(4).default([]),
  country_hints: z.array(z.string().trim().min(2).max(4)).max(4).default([]),
  era_decade: z.number().int().min(1920).max(2030).nullable().default(null),
  desired_emotions: DesiredEmotionsSchema,
  musical_preferences: MusicalPreferencesSchema.default({}),
  constraints: NegativeConstraintsSchema.default({
    avoid_excessive_sadness: false,
    avoid_high_tempo_peaks: false,
    avoid_aggressive_vocals: false,
    instrumental_friendly: false,
  }),
  mood_regulation_mode: z.enum(MOOD_REGULATION_MODES).default('match'),
  summary: z.string().trim().max(220).default(''),
});

export type PreferenceProfile = z.infer<typeof PreferenceProfileSchema>;
export type PreferenceProfileInput = z.input<typeof PreferenceProfileSchema>;

/**
 * Privacy-first discovery request schema.
 * Preferred payload sends ONLY structured preferences extracted in the browser
 * (`profile`, `moodTags`, `regulationMode`, `constraints`) — zero raw prompt text.
 * Legacy `prompt` remains optional only for API backwards compatibility and is
 * never forwarded to any external AI provider or persisted/logged.
 */
export const DiscoverRequestSchema = z
  .object({
    prompt: z.string().trim().min(4, 'Describe at least one song, artist, or mood.').max(MAX_PROMPT_LENGTH).optional(),
    moodTags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
    regulationMode: z.enum(MOOD_REGULATION_MODES).default('maintain'),
    constraints: z
      .object({
        avoidExcessiveSadness: z.boolean().default(false),
        avoidHighTempoPeaks: z.boolean().default(false),
        instrumentalFriendly: z.boolean().default(false),
      })
      .default({
        avoidExcessiveSadness: false,
        avoidHighTempoPeaks: false,
        instrumentalFriendly: false,
      }),
    profile: PreferenceProfileSchema.nullable().optional(),
    diagnostic: BrowserAIDiagnosticSchema.nullable().optional(),
    promptStorageConsent: z.boolean().default(false),
    engineUsed: z
      .enum(['transformers-webgpu', 'transformers-wasm', 'deterministic-rules'])
      .optional(),
    modelId: z.string().trim().max(120).nullable().optional(),
  })
  .refine(
    (data) => Boolean(data.profile || (data.prompt && data.prompt.length >= 4) || data.moodTags.length > 0),
    { message: 'Provide extracted preferences, mood tags, or a short description.' }
  );

export type DiscoverRequest = z.infer<typeof DiscoverRequestSchema>;
