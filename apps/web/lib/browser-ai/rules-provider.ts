import { GEMS_DIMENSIONS } from '@afterhours/shared';
import { parseMusicText } from './parse';
import type {
  ModelLoadProgress,
  MusicUnderstandingProvider,
  MusicUnderstandingWithDiagnostics,
} from './provider';
import {
  BrowserAIDiagnosticSchema,
  type BrowserAIDiagnostic,
  MusicPreferencesSchema,
  type MusicPreferences,
} from './schemas';

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, Number(value.toFixed(4))));
}

/**
 * Pure deterministic, zero-download music understanding provider.
 * Used on low-memory devices, offline/failed model downloads, or timeouts.
 * Never sends visitor text to any external AI API.
 */
export class RuleBasedMusicUnderstandingProvider implements MusicUnderstandingProvider {
  readonly id = 'deterministic-rules';
  readonly modelId = null;
  readonly backend = 'rules' as const;
  private initTimeMs = 0;

  async initialise(onProgress?: (progress: ModelLoadProgress) => void): Promise<void> {
    const t0 = Date.now();
    onProgress?.({
      status: 'fallback',
      progress: 100,
      backend: 'rules',
      message: 'Using lightweight on-device rules.',
    });
    this.initTimeMs = Math.max(0, Date.now() - t0);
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

    const parsed = parseMusicText(trimmed);

    const scores: Record<string, number> = {};
    const keywordScores: Record<string, number> = {};
    for (const dim of GEMS_DIMENSIONS) {
      const kw = parsed.emotionKeywords[dim];
      if (kw !== undefined) keywordScores[dim] = clamp01(kw);
      scores[dim] = kw ?? 0.28;
    }

    const hasPos = (parsed.emotionKeywords.joyful_activation ?? 0) > 0 || (parsed.emotionKeywords.tenderness ?? 0) > 0;
    const hasSad = (parsed.emotionKeywords.sadness ?? 0) > 0;
    const hasPower = (parsed.emotionKeywords.power ?? 0) > 0;
    const hasTension = (parsed.emotionKeywords.tension ?? 0) > 0;

    let valence = 0.5;
    if (hasPos || hasSad || hasTension) {
      const posVal = Math.max(
        parsed.emotionKeywords.joyful_activation ?? 0,
        (parsed.emotionKeywords.tenderness ?? 0) * 0.8,
        (parsed.emotionKeywords.peacefulness ?? 0) * 0.72,
        (parsed.emotionKeywords.wonder ?? 0) * 0.65
      );
      const negVal = Math.max(
        parsed.emotionKeywords.sadness ?? 0,
        (parsed.emotionKeywords.tension ?? 0) * 0.7
      );
      valence = 0.5 + 0.4 * (posVal - negVal);
    }

    let arousal =
      parsed.energyHint === 'high'
        ? 0.84
        : parsed.energyHint === 'medium'
        ? 0.52
        : parsed.energyHint === 'low'
        ? 0.22
        : hasPower || hasTension
        ? 0.76
        : 0.46;

    if (parsed.avoidExcessiveSadness) {
      scores.sadness = Math.min(scores.sadness, 0.38);
      valence = Math.max(valence, 0.48);
    }
    if (parsed.avoidHighTempoPeaks) {
      arousal = Math.min(arousal, 0.5);
    }

    const musicalPrefs: MusicPreferences['musical_preferences'] = {};
    for (const [k, v] of Object.entries(parsed.musicalKeywords)) {
      musicalPrefs[k as keyof typeof musicalPrefs] = clamp01(v);
    }
    if (parsed.energyHint === 'high') {
      musicalPrefs.energy = Math.max(musicalPrefs.energy ?? 0, 0.84);
    } else if (parsed.energyHint === 'low') {
      musicalPrefs.energy = Math.min(musicalPrefs.energy ?? 0.24, 0.28);
    }

    const experienceParts: string[] = [];
    if (parsed.desiredEmotionLabels.length > 0) {
      experienceParts.push(parsed.desiredEmotionLabels.slice(0, 4).join(', '));
    } else if (parsed.referenceSong) {
      experienceParts.push(`similar atmosphere to ${parsed.referenceSong.title}`);
    } else if (parsed.genreHints.length > 0) {
      experienceParts.push(parsed.genreHints.slice(0, 3).join(', '));
    } else {
      experienceParts.push('balanced listening sequence');
    }
    if (parsed.avoidEmotionLabels.length > 0) {
      experienceParts.push(`without ${parsed.avoidEmotionLabels.slice(0, 2).join(' or ')}`);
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
      desired_emotions: parsed.desiredEmotionLabels,
      avoid_emotions: parsed.avoidEmotionLabels,
      energy: parsed.energyHint ?? (arousal < 0.38 ? 'low' : arousal > 0.65 ? 'high' : 'medium'),
      desired_experience: experienceParts.join(' ').slice(0, 220),
      emotion_scores: emotionScores,
      musical_preferences: musicalPrefs,
      constraints: {
        avoid_excessive_sadness: parsed.avoidExcessiveSadness,
        avoid_high_tempo_peaks: parsed.avoidHighTempoPeaks,
        avoid_aggressive_vocals: parsed.avoidAggressiveVocals,
        instrumental_friendly: parsed.instrumentalFriendly,
      },
      mood_regulation_mode: parsed.regulationModeHint ?? 'match',
      engine_used: 'deterministic-rules',
      model_id: null,
      is_estimate: true,
    };

    const preferences = MusicPreferencesSchema.parse(candidate);
    const diagnostic: BrowserAIDiagnostic = BrowserAIDiagnosticSchema.parse({
      trace_schema_version: '1.0',
      model_provider: 'deterministic-rules',
      model_name: null,
      model_version: 'rules-v1',
      inference_backend: 'rules',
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
      extracted_musical_preferences: musicalPrefs,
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
        avoid_excessive_sadness: parsed.avoidExcessiveSadness,
        avoid_high_tempo_peaks: parsed.avoidHighTempoPeaks,
        avoid_aggressive_vocals: parsed.avoidAggressiveVocals,
        instrumental_friendly: parsed.instrumentalFriendly,
        negation_scores: {},
      },
      confidence_values: {
        keyword_signal_ratio: clamp01(
          Object.keys(keywordScores).length > 0 ? Math.min(1, Object.keys(keywordScores).length / 4) : 0.35
        ),
      },
      semantic_scores: {},
      keyword_scores: keywordScores,
      blended_scores: emotionScores,
      fallback_status: { triggered: false, reason: null },
      parsing_errors: [],
      model_errors: [],
    });

    return { preferences, diagnostic };
  }
}
