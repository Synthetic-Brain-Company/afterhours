import { z } from 'zod';
import { MOOD_REGULATION_MODES } from '@afterhours/shared';
import type { PreferenceProfile } from '@/lib/ai/schemas';

const UnitScore = z.number().finite().min(0).max(1);

export const ReferenceSongSchema = z.object({
  title: z.string().trim().min(1).max(160),
  artist: z.string().trim().min(1).max(160).nullable().default(null),
});

export const EmotionScoresSchema = z.object({
  wonder: UnitScore,
  transcendence: UnitScore,
  tenderness: UnitScore,
  nostalgia: UnitScore,
  peacefulness: UnitScore,
  power: UnitScore,
  joyful_activation: UnitScore,
  tension: UnitScore,
  sadness: UnitScore,
  valence: UnitScore,
  arousal: UnitScore,
});

export const MusicalPreferenceScoresSchema = z.object({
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

export const MusicConstraintsSchema = z.object({
  avoid_excessive_sadness: z.boolean().default(false),
  avoid_high_tempo_peaks: z.boolean().default(false),
  avoid_aggressive_vocals: z.boolean().default(false),
  instrumental_friendly: z.boolean().default(false),
});

export const MusicPreferencesSchema = z.object({
  reference_song: ReferenceSongSchema.nullable().default(null),
  reference_artists: z.array(z.string().trim().min(1).max(120)).max(5).default([]),
  genre_hints: z.array(z.string().trim().min(1).max(40)).max(6).default([]),
  language_hints: z.array(z.string().trim().min(2).max(12)).max(4).default([]),
  country_hints: z.array(z.string().trim().min(2).max(4)).max(4).default([]),
  era_decade: z.number().int().min(1920).max(2030).nullable().default(null),
  desired_emotions: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
  avoid_emotions: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
  energy: z.enum(['low', 'medium', 'high']).nullable().default(null),
  desired_experience: z.string().trim().max(220).default(''),
  emotion_scores: EmotionScoresSchema,
  musical_preferences: MusicalPreferenceScoresSchema.default({}),
  constraints: MusicConstraintsSchema.default({
    avoid_excessive_sadness: false,
    avoid_high_tempo_peaks: false,
    avoid_aggressive_vocals: false,
    instrumental_friendly: false,
  }),
  mood_regulation_mode: z.enum(MOOD_REGULATION_MODES).default('match'),
  engine_used: z.enum(['transformers-webgpu', 'transformers-wasm', 'deterministic-rules']),
  model_id: z.string().nullable().default(null),
  is_estimate: z.literal(true).default(true),
});

export type MusicPreferences = z.infer<typeof MusicPreferencesSchema>;

export const BrowserAIDiagnosticSchema = z.object({
  trace_schema_version: z.literal('1.0').default('1.0'),
  model_provider: z.enum(['transformers-js', 'deterministic-rules']),
  model_name: z.string().trim().max(120).nullable().default(null),
  model_version: z.string().trim().max(40).default('q8-v1'),
  inference_backend: z.enum(['webgpu', 'wasm', 'rules']),
  init_time_ms: z.number().finite().min(0).max(120_000).default(0),
  inference_time_ms: z.number().finite().min(0).max(120_000).default(0),
  parsed_clauses: z.object({
    has_reference_song: z.boolean(),
    has_negation: z.boolean(),
    positive_token_count: z.number().int().min(0).max(500),
    negative_token_count: z.number().int().min(0).max(500),
    positive_text: z.string().trim().max(500).optional(),
    negative_text: z.string().trim().max(500).optional(),
  }),
  extracted_emotions: z.record(z.string(), z.number().finite().min(0).max(1)).default({}),
  extracted_musical_preferences: z.record(z.string(), z.number().finite().min(0).max(1)).default({}),
  genre_detection: z.array(z.string().trim().max(40)).max(10).default([]),
  language_country_detection: z.object({
    languages: z.array(z.string().trim().max(12)).max(6).default([]),
    countries: z.array(z.string().trim().max(4)).max(6).default([]),
    era_decade: z.number().int().min(1920).max(2030).nullable().default(null),
  }),
  reference_extraction: z.object({
    title: z.string().trim().max(160).nullable().default(null),
    artist: z.string().trim().max(160).nullable().default(null),
    artists_mentioned: z.array(z.string().trim().max(120)).max(6).default([]),
  }),
  negative_constraint_detection: z.object({
    avoid_excessive_sadness: z.boolean().default(false),
    avoid_high_tempo_peaks: z.boolean().default(false),
    avoid_aggressive_vocals: z.boolean().default(false),
    instrumental_friendly: z.boolean().default(false),
    negation_scores: z.record(z.string(), z.number().finite().min(0).max(1)).default({}),
  }),
  confidence_values: z.record(z.string(), z.number().finite().min(0).max(1)).default({}),
  semantic_scores: z.record(z.string(), z.number().finite().min(0).max(1)).default({}),
  keyword_scores: z.record(z.string(), z.number().finite().min(0).max(1)).default({}),
  blended_scores: z.record(z.string(), z.number().finite().min(0).max(1)).default({}),
  fallback_status: z.object({
    triggered: z.boolean(),
    reason: z.string().trim().max(240).nullable().default(null),
  }),
  parsing_errors: z.array(z.string().trim().max(200)).max(10).default([]),
  model_errors: z.array(z.string().trim().max(200)).max(10).default([]),
});

export type BrowserAIDiagnostic = z.infer<typeof BrowserAIDiagnosticSchema>;

/**
 * Converts validated browser MusicPreferences into the compact structured
 * PreferenceProfile expected by the server-side recommendation engine.
 * Never includes the raw visitor prose.
 */
export function toPreferenceProfile(prefs: MusicPreferences): PreferenceProfile {
  return {
    reference_track: prefs.reference_song
      ? { title: prefs.reference_song.title, artist: prefs.reference_song.artist }
      : null,
    reference_artists: prefs.reference_artists,
    genre_hints: prefs.genre_hints,
    language_hints: prefs.language_hints,
    country_hints: prefs.country_hints,
    era_decade: prefs.era_decade,
    desired_emotions: prefs.emotion_scores,
    musical_preferences: prefs.musical_preferences,
    constraints: prefs.constraints,
    mood_regulation_mode: prefs.mood_regulation_mode,
    summary: prefs.desired_experience,
  };
}
