import {
  generateGroundedTrackExplanation,
  type TrackExplanationInput,
  type TrackExplanationResult,
} from './explain';
import type { ModelLoadProgress, MusicUnderstandingProvider } from './provider';
import { RuleBasedMusicUnderstandingProvider } from './rules-provider';
import { MusicPreferencesSchema, type MusicPreferences } from './schemas';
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

/**
 * Analyses visitor text fully inside the browser, strictly validating output
 * with Zod and falling back to deterministic rules if neural inference fails.
 */
export async function analyseInBrowser(
  text: string,
  opts?: {
    onProgress?: (progress: ModelLoadProgress) => void;
    provider?: MusicUnderstandingProvider;
    transformersOptions?: TransformersProviderOptions;
  }
): Promise<{ preferences: MusicPreferences; fallbackReason: string | null }> {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('Describe a song, artist, or mood first.');
  }

  if (opts?.provider) {
    try {
      const res = await opts.provider.analyse(trimmed);
      return { preferences: MusicPreferencesSchema.parse(res), fallbackReason: null };
    } catch (err) {
      const rules = new RuleBasedMusicUnderstandingProvider();
      const res = await rules.analyse(trimmed);
      return {
        preferences: MusicPreferencesSchema.parse(res),
        fallbackReason: err instanceof Error ? err.message : 'Neural inference failed.',
      };
    }
  }

  const { provider, fallbackReason: initFallback } = await getBrowserMusicProvider({
    onProgress: opts?.onProgress,
    transformersOptions: opts?.transformersOptions,
  });

  try {
    const res = await provider.analyse(trimmed);
    return { preferences: MusicPreferencesSchema.parse(res), fallbackReason: initFallback };
  } catch (err) {
    const rules = new RuleBasedMusicUnderstandingProvider();
    await rules.initialise(opts?.onProgress);
    singletonProvider = rules;
    const reason = err instanceof Error ? err.message : 'Browser inference failed.';
    fallbackReason = reason;
    const res = await rules.analyse(trimmed);
    return { preferences: MusicPreferencesSchema.parse(res), fallbackReason: reason };
  }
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
