import {
  generateGroundedTrackExplanation,
  type TrackExplanationInput,
  type TrackExplanationResult,
} from './explain';
import type { ModelLoadProgress, MusicUnderstandingProvider } from './provider';
import { RuleBasedMusicUnderstandingProvider } from './rules-provider';
import {
  type BrowserAIDiagnostic,
  MusicPreferencesSchema,
  type MusicPreferences,
} from './schemas';
import {
  TransformersMusicUnderstandingProvider,
  type TransformersProviderOptions,
} from './transformers-provider';

let singletonProvider: MusicUnderstandingProvider | null = null;
let fallbackReason: string | null = null;

/**
 * Returns a resilient in-browser provider:
 *   1. Tries Transformers.js (WebGPU → WASM, lazy cached ~23 MB q8 model).
 *   2. Falls back transparently to deterministic rules on failure/timeout/low memory.
 * Never contacts any external AI inference API.
 */
export async function getBrowserMusicProvider(opts?: {
  onProgress?: (progress: ModelLoadProgress) => void;
  transformersOptions?: TransformersProviderOptions;
}): Promise<{ provider: MusicUnderstandingProvider; fallbackReason: string | null }> {
  if (singletonProvider) {
    return { provider: singletonProvider, fallbackReason };
  }

  const neural = new TransformersMusicUnderstandingProvider(opts?.transformersOptions);
  try {
    await neural.initialise(opts?.onProgress);
    singletonProvider = neural;
    fallbackReason = null;
    return { provider: neural, fallbackReason: null };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Browser model unavailable.';
    const rules = new RuleBasedMusicUnderstandingProvider();
    await rules.initialise(opts?.onProgress);
    singletonProvider = rules;
    fallbackReason = reason;
    return { provider: rules, fallbackReason: reason };
  }
}

function buildSyntheticDiagnostic(
  prefs: MusicPreferences,
  opts?: { reason?: string | null; modelError?: string | null }
): BrowserAIDiagnostic {
  return {
    trace_schema_version: '1.0',
    model_provider: prefs.engine_used === 'deterministic-rules' ? 'deterministic-rules' : 'transformers-js',
    model_name: prefs.model_id ?? null,
    model_version: prefs.engine_used === 'deterministic-rules' ? 'rules-v1' : 'q8-v1',
    inference_backend:
      prefs.engine_used === 'transformers-webgpu'
        ? 'webgpu'
        : prefs.engine_used === 'transformers-wasm'
        ? 'wasm'
        : 'rules',
    init_time_ms: 0,
    inference_time_ms: 0,
    parsed_clauses: {
      has_reference_song: Boolean(prefs.reference_song),
      has_negation: prefs.avoid_emotions.length > 0,
      positive_token_count: 0,
      negative_token_count: 0,
    },
    extracted_emotions: prefs.emotion_scores,
    extracted_musical_preferences: prefs.musical_preferences as Record<string, number>,
    genre_detection: prefs.genre_hints,
    language_country_detection: {
      languages: prefs.language_hints,
      countries: prefs.country_hints,
      era_decade: prefs.era_decade,
    },
    reference_extraction: {
      title: prefs.reference_song?.title ?? null,
      artist: prefs.reference_song?.artist ?? null,
      artists_mentioned: prefs.reference_artists,
    },
    negative_constraint_detection: {
      ...prefs.constraints,
      negation_scores: {},
    },
    confidence_values: {},
    semantic_scores: {},
    keyword_scores: {},
    blended_scores: prefs.emotion_scores,
    fallback_status: {
      triggered: Boolean(opts?.reason),
      reason: opts?.reason ?? null,
    },
    parsing_errors: [],
    model_errors: opts?.modelError ? [opts.modelError.slice(0, 200)] : [],
  };
}

/**
 * Analyses visitor text fully inside the browser, returning both validated preferences
 * and structured diagnostics (never contacting any external AI API).
 */
export async function analyseWithDiagnosticsInBrowser(
  text: string,
  opts?: {
    onProgress?: (progress: ModelLoadProgress) => void;
    provider?: MusicUnderstandingProvider;
    transformersOptions?: TransformersProviderOptions;
  }
): Promise<{
  preferences: MusicPreferences;
  diagnostic: BrowserAIDiagnostic;
  fallbackReason: string | null;
}> {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('Describe a song, artist, or mood first.');
  }

  const runProvider = async (
    p: MusicUnderstandingProvider,
    fbReason: string | null,
    modelErr: string | null
  ) => {
    if (p.analyseWithDiagnostics) {
      const res = await p.analyseWithDiagnostics(trimmed);
      const preferences = MusicPreferencesSchema.parse(res.preferences);
      const diagnostic: BrowserAIDiagnostic = {
        ...res.diagnostic,
        fallback_status: {
          triggered: Boolean(fbReason) || res.diagnostic.fallback_status.triggered,
          reason: fbReason ?? res.diagnostic.fallback_status.reason,
        },
        model_errors: modelErr
          ? [...res.diagnostic.model_errors, modelErr.slice(0, 200)]
          : res.diagnostic.model_errors,
      };
      return { preferences, diagnostic, fallbackReason: fbReason };
    }
    const preferences = MusicPreferencesSchema.parse(await p.analyse(trimmed));
    return {
      preferences,
      diagnostic: buildSyntheticDiagnostic(preferences, { reason: fbReason, modelError: modelErr }),
      fallbackReason: fbReason,
    };
  };

  if (opts?.provider) {
    try {
      return await runProvider(opts.provider, null, null);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Neural inference failed.';
      const rules = new RuleBasedMusicUnderstandingProvider();
      await rules.initialise(opts?.onProgress);
      return await runProvider(rules, reason, reason);
    }
  }

  const { provider, fallbackReason: initFallback } = await getBrowserMusicProvider({
    onProgress: opts?.onProgress,
    transformersOptions: opts?.transformersOptions,
  });

  try {
    return await runProvider(provider, initFallback, initFallback);
  } catch (err) {
    const rules = new RuleBasedMusicUnderstandingProvider();
    await rules.initialise(opts?.onProgress);
    singletonProvider = rules;
    const reason = err instanceof Error ? err.message : 'Browser inference failed.';
    fallbackReason = reason;
    return await runProvider(rules, reason, reason);
  }
}

export async function analyseInBrowser(
  text: string,
  opts?: {
    onProgress?: (progress: ModelLoadProgress) => void;
    provider?: MusicUnderstandingProvider;
    transformersOptions?: TransformersProviderOptions;
  }
): Promise<{ preferences: MusicPreferences; fallbackReason: string | null }> {
  const { preferences, fallbackReason: reason } = await analyseWithDiagnosticsInBrowser(text, opts);
  return { preferences, fallbackReason: reason };
}

export function resetBrowserMusicProviderForTests(): void {
  singletonProvider = null;
  fallbackReason = null;
}

export type { TrackExplanationInput, TrackExplanationResult };

/**
 * Generates a plain-language match writeup inside the browser using the cached
 * Transformers.js model (WebGPU/WASM) with deterministic fallback. Zero external AI calls.
 */
export async function explainTrackMatchInBrowser(
  input: TrackExplanationInput,
  opts?: {
    provider?: MusicUnderstandingProvider;
    transformersOptions?: TransformersProviderOptions;
  }
): Promise<TrackExplanationResult> {
  if (opts?.provider) {
    return generateGroundedTrackExplanation(
      input,
      opts.provider.embedTexts
        ? (texts) => opts.provider!.embedTexts!(texts)
        : undefined
    );
  }

  try {
    const { provider } = await getBrowserMusicProvider({
      transformersOptions: opts?.transformersOptions,
    });
    return generateGroundedTrackExplanation(
      input,
      provider.embedTexts ? (texts) => provider.embedTexts!(texts) : undefined
    );
  } catch {
    return generateGroundedTrackExplanation(input, undefined);
  }
}
