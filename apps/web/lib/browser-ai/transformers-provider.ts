import { GEMS_DIMENSIONS, type MoodRegulationMode } from '@afterhours/shared';
import {
  EMOTION_ANCHORS,
  ENERGY_ANCHORS,
  MUSICAL_ANCHORS,
  NEGATION_CONCEPT_ANCHORS,
  REGULATION_ANCHORS,
} from './anchors';
import { parseMusicText } from './parse';
import type {
  InferenceBackend,
  ModelLoadProgress,
  MusicUnderstandingProvider,
  MusicUnderstandingWithDiagnostics,
} from './provider';
import { detectRuntimeCapabilities, withTimeout } from './runtime';
import {
  BrowserAIDiagnosticSchema,
  type BrowserAIDiagnostic,
  MusicPreferencesSchema,
  type MusicPreferences,
} from './schemas';

export const DEFAULT_BROWSER_MODEL_ID = 'Xenova/all-MiniLM-L6-v2';

export type EmbeddingFn = (
  input: string | string[],
  options: { pooling: 'mean'; normalize: true }
) => Promise<{ data: Float32Array | number[]; dims?: number[] }>;

export interface TransformersProviderOptions {
  modelId?: string;
  initTimeoutMs?: number;
  inferenceTimeoutMs?: number;
  /** Optional injectable loader for unit testing without network downloads. */
  loadPipeline?: (opts: {
    modelId: string;
    device: 'webgpu' | 'wasm';
    onProgress?: (progress: ModelLoadProgress) => void;
  }) => Promise<EmbeddingFn>;
  /** Optional capability probe override for unit tests. */
  probeCapabilities?: typeof detectRuntimeCapabilities;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, Number(value.toFixed(4))));
}

function dot(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += a[i] * b[i];
  return sum;
}

/** Map MiniLM cosine similarity (~0.08..0.55 on short music queries) smoothly into [0..1]. */
function simToScore(sim: number): number {
  return clamp01((sim - 0.06) / 0.46);
}

function extractVectors(
  output: { data: Float32Array | number[]; dims?: number[] },
  expectedCount: number
): number[][] {
  const raw = output?.data;
  if (!raw || raw.length === 0) {
    throw new Error('Model returned empty embedding tensor.');
  }
  const arr = Array.from(raw, Number);
  if (arr.some((v) => !Number.isFinite(v))) {
    throw new Error('Model returned non-finite embedding values.');
  }
  if (arr.length % expectedCount !== 0) {
    throw new Error('Model embedding dimension mismatch.');
  }
  const dim = arr.length / expectedCount;
  if (dim < 8) {
    throw new Error('Model embedding dimension unexpectedly small.');
  }
  const rows: number[][] = [];
  for (let i = 0; i < expectedCount; i++) {
    rows.push(arr.slice(i * dim, (i + 1) * dim));
  }
  return rows;
}

async function defaultLoadPipeline(opts: {
  modelId: string;
  device: 'webgpu' | 'wasm';
  onProgress?: (progress: ModelLoadProgress) => void;
}): Promise<EmbeddingFn> {
  const mod = await import('@huggingface/transformers');
  if (mod.env) {
    mod.env.allowLocalModels = false;
    mod.env.useBrowserCache = true;
  }

  const pipe = await mod.pipeline('feature-extraction', opts.modelId, {
    device: opts.device,
    dtype: 'q8',
    progress_callback: (info: { status?: string; progress?: number; file?: string }) => {
      if (info.status === 'progress' && typeof info.progress === 'number') {
        opts.onProgress?.({
          status: 'downloading',
          progress: Math.round(Math.max(0, Math.min(100, info.progress))),
          file: info.file,
          backend: opts.device,
          message: `Downloading local model (${Math.round(info.progress)}%)`,
        });
      }
    },
  });

  return pipe as unknown as EmbeddingFn;
}

export class TransformersMusicUnderstandingProvider implements MusicUnderstandingProvider {
  readonly id = 'transformers-js';
  readonly modelId: string;
  private _backend: InferenceBackend = 'wasm';
  private initTimeMs = 0;
  private embedder: EmbeddingFn | null = null;
  private readonly initTimeoutMs: number;
  private readonly inferenceTimeoutMs: number;
  private readonly loadPipeline: NonNullable<TransformersProviderOptions['loadPipeline']>;
  private readonly probeCapabilities: typeof detectRuntimeCapabilities;

  // Cached prototype vectors embedded once per session.
  private emotionVecs: Record<string, number[]> | null = null;
  private musicalVecs: Record<string, number[]> | null = null;
  private energyVecs: Record<string, number[]> | null = null;
  private regulationVecs: Record<string, number[]> | null = null;
  private negationVecs: Record<string, number[]> | null = null;

  constructor(options?: TransformersProviderOptions) {
    this.modelId = options?.modelId ?? DEFAULT_BROWSER_MODEL_ID;
    this.initTimeoutMs = options?.initTimeoutMs ?? 25_000;
    this.inferenceTimeoutMs = options?.inferenceTimeoutMs ?? 10_000;
    this.loadPipeline = options?.loadPipeline ?? defaultLoadPipeline;
    this.probeCapabilities = options?.probeCapabilities ?? detectRuntimeCapabilities;
  }

  get backend(): InferenceBackend {
    return this._backend;
  }

  async initialise(onProgress?: (progress: ModelLoadProgress) => void): Promise<void> {
    if (this.embedder && this.emotionVecs) {
      onProgress?.({ status: 'ready', progress: 100, backend: this._backend });
      return;
    }

    onProgress?.({
      status: 'detecting',
      progress: 5,
      message: 'Checking browser WebGPU/WASM support',
    });

    const caps = await this.probeCapabilities();
    if (caps.recommendedBackend === 'rules') {
      throw new Error(
        caps.lowMemory
          ? 'Device reported low memory; skipping neural model download.'
          : 'Neither WebGPU nor WebAssembly is available in this environment.'
      );
    }

    const attempts: Array<'webgpu' | 'wasm'> =
      caps.recommendedBackend === 'webgpu' && caps.hasWasm
        ? ['webgpu', 'wasm']
        : [caps.recommendedBackend];

    let lastError: unknown = null;
    for (const device of attempts) {
      try {
        const initStartedAt = Date.now();
        onProgress?.({
          status: 'loading',
          progress: 12,
          backend: device,
          message: `Initialising ${device.toUpperCase()} model`,
        });

        const pipe = await withTimeout(
          this.loadPipeline({ modelId: this.modelId, device, onProgress }),
          this.initTimeoutMs,
          `Model init timed out on ${device}`
        );

        this.embedder = pipe;
        this._backend = device;
        await this.warmAnchors();
        this.initTimeMs = Math.max(0, Date.now() - initStartedAt);

        onProgress?.({
          status: 'ready',
          progress: 100,
          backend: device,
          message: `Local model ready (${device.toUpperCase()})`,
        });
        return;
      } catch (err) {
        lastError = err;
        this.embedder = null;
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Failed to load browser model on WebGPU and WASM.');
  }

  private async warmAnchors(): Promise<void> {
    if (!this.embedder) throw new Error('Embedder not initialised.');

    const emotionKeys = Object.keys(EMOTION_ANCHORS) as Array<keyof typeof EMOTION_ANCHORS>;
    const musicalKeys = Object.keys(MUSICAL_ANCHORS) as Array<keyof typeof MUSICAL_ANCHORS>;
    const energyKeys = Object.keys(ENERGY_ANCHORS) as Array<keyof typeof ENERGY_ANCHORS>;
    const regKeys = Object.keys(REGULATION_ANCHORS) as Array<keyof typeof REGULATION_ANCHORS>;
    const negKeys = Object.keys(NEGATION_CONCEPT_ANCHORS) as Array<
      keyof typeof NEGATION_CONCEPT_ANCHORS
    >;

    const allTexts = [
      ...emotionKeys.map((k) => EMOTION_ANCHORS[k]),
      ...musicalKeys.map((k) => MUSICAL_ANCHORS[k]),
      ...energyKeys.map((k) => ENERGY_ANCHORS[k]),
      ...regKeys.map((k) => REGULATION_ANCHORS[k]),
      ...negKeys.map((k) => NEGATION_CONCEPT_ANCHORS[k]),
    ];

    const output = await withTimeout(
      this.embedder(allTexts, { pooling: 'mean', normalize: true }),
      this.inferenceTimeoutMs,
      'Anchor embedding timed out.'
    );
    const vecs = extractVectors(output, allTexts.length);

    let cursor = 0;
    this.emotionVecs = {};
    for (const k of emotionKeys) this.emotionVecs[k] = vecs[cursor++];
    this.musicalVecs = {};
    for (const k of musicalKeys) this.musicalVecs[k] = vecs[cursor++];
    this.energyVecs = {};
    for (const k of energyKeys) this.energyVecs[k] = vecs[cursor++];
    this.regulationVecs = {};
    for (const k of regKeys) this.regulationVecs[k] = vecs[cursor++];
    this.negationVecs = {};
    for (const k of negKeys) this.negationVecs[k] = vecs[cursor++];
  }

  async analyse(text: string): Promise<MusicPreferences> {
    const { preferences } = await this.analyseWithDiagnostics(text);
    return preferences;
  }

  async analyseWithDiagnostics(text: string): Promise<MusicUnderstandingWithDiagnostics> {
    const startedAt = Date.now();
    const trimmed = text.trim();
    if (!trimmed) {
      throw new Error('Describe a song, artist, or mood before analysing.');
    }
    if (!this.embedder || !this.emotionVecs || !this.musicalVecs || !this.energyVecs || !this.regulationVecs || !this.negationVecs) {
      throw new Error('Browser model is not initialised.');
    }

    const parsed = parseMusicText(trimmed);
    const textsToEmbed = parsed.negativeText
      ? [parsed.positiveText, parsed.negativeText]
      : [parsed.positiveText];

    const output = await withTimeout(
      this.embedder(textsToEmbed, { pooling: 'mean', normalize: true }),
      this.inferenceTimeoutMs,
      'Browser model inference timed out.'
    );
    const [posVec, negVec] = extractVectors(output, textsToEmbed.length);

    // Blend semantic similarity (45%) with explicit keyword priors (55% when matched).
    const scores: Record<string, number> = {};
    const semanticScores: Record<string, number> = {};
    const keywordScores: Record<string, number> = {};
    for (const dim of GEMS_DIMENSIONS) {
      const sem = simToScore(dot(posVec, this.emotionVecs[dim]));
      semanticScores[dim] = clamp01(sem);
      const kw = parsed.emotionKeywords[dim];
      if (kw !== undefined) keywordScores[dim] = clamp01(kw);
      scores[dim] = kw !== undefined ? clamp01(0.45 * sem + 0.55 * kw) : clamp01(sem);
    }

    const negSadScore = negVec ? clamp01(dot(negVec, this.negationVecs.excessive_sadness)) : 0;
    const negTempoScore = negVec ? clamp01(dot(negVec, this.negationVecs.high_tempo_peaks)) : 0;
    const negVocalScore = negVec ? clamp01(dot(negVec, this.negationVecs.aggressive_vocals)) : 0;

    // Check semantic negation clause for implicit exclusions ("nothing overly bleak", "no frantic beat").
    const avoidExcessiveSadness =
      parsed.avoidExcessiveSadness || negSadScore > 0.34;
    const avoidHighTempoPeaks =
      parsed.avoidHighTempoPeaks || negTempoScore > 0.34;
    const avoidAggressiveVocals =
      parsed.avoidAggressiveVocals || negVocalScore > 0.34;

    // Semantic energy classification.
    const energyScores = {
      low: dot(posVec, this.energyVecs.low),
      medium: dot(posVec, this.energyVecs.medium),
      high: dot(posVec, this.energyVecs.high),
    };
    const topEnergy = (Object.entries(energyScores).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'low') as
      | 'low'
      | 'medium'
      | 'high';
    const energy = parsed.energyHint ?? (avoidHighTempoPeaks && topEnergy === 'high' ? 'medium' : topEnergy);

    // Russell (1980) valence/arousal estimates.
    const posLift = Math.max(scores.joyful_activation, scores.wonder * 0.72, scores.peacefulness * 0.7);
    const negWeight = Math.max(scores.sadness, scores.tension * 0.85);
    let valence = 0.5 + 0.34 * (posLift - negWeight);
    let arousal =
      energy === 'high' ? 0.74 : energy === 'medium' ? 0.5 : 0.32;
    arousal = 0.6 * arousal + 0.4 * Math.max(scores.power, scores.tension, scores.joyful_activation * 0.8, 0.2);

    if (avoidExcessiveSadness) {
      scores.sadness = Math.min(scores.sadness, 0.44);
      valence = Math.max(valence, 0.42);
    }
    if (avoidHighTempoPeaks) {
      arousal = Math.min(arousal, 0.52);
    }

    // Semantic musical preference scores.
    const musicalPreferences: MusicPreferences['musical_preferences'] = {};
    for (const key of Object.keys(MUSICAL_ANCHORS) as Array<keyof typeof MUSICAL_ANCHORS>) {
      const sem = simToScore(dot(posVec, this.musicalVecs[key]));
      const kw = parsed.musicalKeywords[key];
      const blended = kw !== undefined ? clamp01(0.35 * sem + 0.65 * kw) : clamp01(sem);
      if (blended >= 0.48 || kw !== undefined) {
        musicalPreferences[key] = blended;
      }
    }
    if (energy === 'high') {
      musicalPreferences.energy = Math.max(musicalPreferences.energy ?? 0, 0.8);
    } else if (energy === 'low') {
      musicalPreferences.energy = Math.min(musicalPreferences.energy ?? 0.25, 0.3);
    }

    // Mood regulation mode.
    const regScores = (Object.keys(REGULATION_ANCHORS) as MoodRegulationMode[]).map((mode) => ({
      mode,
      score: dot(posVec, this.regulationVecs![mode]),
    }));
    regScores.sort((a, b) => b.score - a.score);
    const regulationMode: MoodRegulationMode =
      parsed.regulationModeHint ?? regScores[0]?.mode ?? 'match';

    // Compose human-readable desired_emotions list (keywords first, then top semantic matches).
    const labelMap: Record<string, string> = {
      wonder: 'dreamy',
      transcendence: 'ethereal',
      tenderness: 'tender',
      nostalgia: 'nostalgic',
      peacefulness: 'peaceful',
      power: 'powerful',
      joyful_activation: 'uplifting',
      tension: 'restless',
      sadness: 'melancholic',
    };
    const desiredEmotionLabels = [...parsed.desiredEmotionLabels];
    if (desiredEmotionLabels.length < 3) {
      const topSem = GEMS_DIMENSIONS.map((d) => ({ dim: d, score: scores[d] }))
        .filter((x) => x.score >= 0.5)
        .sort((a, b) => b.score - a.score);
      for (const item of topSem) {
        const lbl = labelMap[item.dim];
        if (lbl && !desiredEmotionLabels.includes(lbl)) {
          desiredEmotionLabels.push(lbl);
        }
        if (desiredEmotionLabels.length >= 4) break;
      }
    }

    const avoidEmotionLabels = [...parsed.avoidEmotionLabels];
    if (avoidExcessiveSadness && !avoidEmotionLabels.includes('excessively sad')) {
      avoidEmotionLabels.push('excessively sad', 'depressing');
    }

    const expParts: string[] = [];
    if (desiredEmotionLabels.length > 0) {
      expParts.push(desiredEmotionLabels.slice(0, 4).join(', '));
    } else if (parsed.referenceSong) {
      expParts.push(`similar atmosphere to ${parsed.referenceSong.title}`);
    } else {
      expParts.push('balanced listening sequence');
    }
    if (avoidEmotionLabels.length > 0) {
      expParts.push(`without ${avoidEmotionLabels.slice(0, 2).join(' or ')}`);
    }

    const emotionScores = {
      wonder: clamp01(scores.wonder),
      transcendence: clamp01(scores.transcendence),
      tenderness: clamp01(scores.tenderness),
      nostalgia: clamp01(scores.nostalgia),
      peacefulness: clamp01(scores.peacefulness),
      power: clamp01(scores.power),
      joyful_activation: clamp01(scores.joyful_activation),
      tension: clamp01(scores.tension),
      sadness: clamp01(scores.sadness),
      valence: clamp01(valence),
      arousal: clamp01(arousal),
    };

    const candidate: MusicPreferences = {
      reference_song: parsed.referenceSong,
      reference_artists: parsed.referenceArtists,
      genre_hints: parsed.genreHints,
      language_hints: parsed.languageHints,
      country_hints: parsed.countryHints,
      era_decade: parsed.eraDecade,
      desired_emotions: desiredEmotionLabels,
      avoid_emotions: [...new Set(avoidEmotionLabels)],
      energy,
      desired_experience: expParts.join(' ').slice(0, 220),
      emotion_scores: emotionScores,
      musical_preferences: musicalPreferences,
      constraints: {
        avoid_excessive_sadness: avoidExcessiveSadness,
        avoid_high_tempo_peaks: avoidHighTempoPeaks,
        avoid_aggressive_vocals: avoidAggressiveVocals,
        instrumental_friendly: parsed.instrumentalFriendly,
      },
      mood_regulation_mode: regulationMode,
      engine_used: this._backend === 'webgpu' ? 'transformers-webgpu' : 'transformers-wasm',
      model_id: this.modelId,
      is_estimate: true,
    };

    const preferences = MusicPreferencesSchema.parse(candidate);
    const sortedEnergy = Object.values(energyScores).sort((a, b) => b - a);
    const energyMargin = clamp01((sortedEnergy[0] ?? 0) - (sortedEnergy[1] ?? 0));
    const diagnostic: BrowserAIDiagnostic = BrowserAIDiagnosticSchema.parse({
      trace_schema_version: '1.0',
      model_provider: 'transformers-js',
      model_name: this.modelId,
      model_version: 'q8-v1',
      inference_backend: this._backend === 'webgpu' ? 'webgpu' : 'wasm',
      init_time_ms: this.initTimeMs,
      inference_time_ms: Math.max(0, Date.now() - startedAt),
      parsed_clauses: {
        has_reference_song: Boolean(parsed.referenceSong),
        has_negation: Boolean(parsed.negativeText),
        positive_token_count: parsed.positiveText.split(/\s+/).filter(Boolean).length,
        negative_token_count: parsed.negativeText ? parsed.negativeText.split(/\s+/).filter(Boolean).length : 0,
        positive_text: parsed.positiveText.slice(0, 500),
        negative_text: parsed.negativeText ? parsed.negativeText.slice(0, 500) : undefined,
      },
      extracted_emotions: emotionScores,
      extracted_musical_preferences: musicalPreferences,
      genre_detection: parsed.genreHints,
      language_country_detection: {
        languages: parsed.languageHints,
        countries: parsed.countryHints,
        era_decade: parsed.eraDecade,
      },
      reference_extraction: {
        title: parsed.referenceSong?.title ?? null,
        artist: parsed.referenceSong?.artist ?? null,
        artists_mentioned: parsed.referenceArtists,
      },
      negative_constraint_detection: {
        avoid_excessive_sadness: avoidExcessiveSadness,
        avoid_high_tempo_peaks: avoidHighTempoPeaks,
        avoid_aggressive_vocals: avoidAggressiveVocals,
        instrumental_friendly: parsed.instrumentalFriendly,
        negation_scores: {
          excessive_sadness: negSadScore,
          high_tempo_peaks: negTempoScore,
          aggressive_vocals: negVocalScore,
        },
      },
      confidence_values: {
        energy_margin: energyMargin,
        top_regulation_similarity: clamp01(regScores[0]?.score ?? 0),
        keyword_hit_count: clamp01(Math.min(1, Object.keys(keywordScores).length / 4)),
      },
      semantic_scores: semanticScores,
      keyword_scores: keywordScores,
      blended_scores: emotionScores,
      fallback_status: { triggered: false, reason: null },
      parsing_errors: [],
      model_errors: [],
    });

    return { preferences, diagnostic };
  }

  async embedTexts(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    if (!this.embedder) {
      throw new Error('Browser model is not initialised.');
    }
    const output = await withTimeout(
      this.embedder(texts, { pooling: 'mean', normalize: true }),
      this.inferenceTimeoutMs,
      'Browser model embedding timed out.'
    );
    return extractVectors(output, texts.length);
  }

  async dispose(): Promise<void> {
    this.embedder = null;
    this.emotionVecs = null;
    this.musicalVecs = null;
    this.energyVecs = null;
    this.regulationVecs = null;
    this.negationVecs = null;
  }
}
