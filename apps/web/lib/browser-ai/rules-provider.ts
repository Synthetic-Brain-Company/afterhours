import { GEMS_DIMENSIONS } from '@afterhours/shared';
import { parseMusicText } from './parse';
import type { ModelLoadProgress, MusicUnderstandingProvider } from './provider';
import { MusicPreferencesSchema, type MusicPreferences } from './schemas';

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

  async initialise(onProgress?: (progress: ModelLoadProgress) => void): Promise<void> {
    onProgress?.({
      status: 'fallback',
      progress: 100,
      backend: 'rules',
      message: 'Using lightweight on-device rules.',
    });
  }

  async analyse(text: string): Promise<MusicPreferences> {
    const trimmed = text.trim();
    if (!trimmed) {
      throw new Error('Describe a song, artist, or mood before analysing.');
    }

    const parsed = parseMusicText(trimmed);

    const scores: Record<string, number> = {};
    for (const dim of GEMS_DIMENSIONS) {
      scores[dim] = parsed.emotionKeywords[dim] ?? 0.35;
    }

    // Derive Russell (1980) valence & arousal estimates carefully from extracted signals.
    const posLift = Math.max(scores.joyful_activation, scores.wonder * 0.72, scores.peacefulness * 0.7);
    const negWeight = Math.max(scores.sadness, scores.tension * 0.85);
    let valence = 0.5 + 0.32 * (posLift - negWeight);

    let arousal =
      parsed.energyHint === 'high'
        ? 0.76
        : parsed.energyHint === 'medium'
        ? 0.5
        : parsed.energyHint === 'low'
        ? 0.32
        : 0.42 + 0.25 * (Math.max(scores.power, scores.tension, scores.joyful_activation) - scores.peacefulness);

    if (parsed.avoidExcessiveSadness) {
      scores.sadness = Math.min(scores.sadness, 0.44);
      valence = Math.max(valence, 0.42);
    }
    if (parsed.avoidHighTempoPeaks) {
      arousal = Math.min(arousal, 0.52);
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

    const experienceParts: string[] = [];
    if (parsed.desiredEmotionLabels.length > 0) {
      experienceParts.push(parsed.desiredEmotionLabels.slice(0, 4).join(', '));
    } else if (parsed.referenceSong) {
      experienceParts.push(`similar atmosphere to ${parsed.referenceSong.title}`);
    } else {
      experienceParts.push('balanced listening sequence');
    }
    if (parsed.avoidEmotionLabels.length > 0) {
      experienceParts.push(`without ${parsed.avoidEmotionLabels.slice(0, 2).join(' or ')}`);
    }

    const candidate: MusicPreferences = {
      reference_song: parsed.referenceSong,
      reference_artists: parsed.referenceArtists,
      desired_emotions: parsed.desiredEmotionLabels,
      avoid_emotions: parsed.avoidEmotionLabels,
      energy: parsed.energyHint ?? (arousal < 0.42 ? 'low' : arousal > 0.65 ? 'high' : 'medium'),
      desired_experience: experienceParts.join(' ').slice(0, 220),
      emotion_scores: emotionScores,
      musical_preferences: {
        ...(parsed.musicalKeywords.acoustic !== undefined ? { acoustic: clamp01(parsed.musicalKeywords.acoustic) } : {}),
        ...(parsed.musicalKeywords.intimate_vocals !== undefined
          ? { intimate_vocals: clamp01(parsed.musicalKeywords.intimate_vocals) }
          : {}),
        ...(parsed.musicalKeywords.dreamy !== undefined ? { dreamy: clamp01(parsed.musicalKeywords.dreamy) } : {}),
        ...(parsed.musicalKeywords.instrumental !== undefined
          ? { instrumental: clamp01(parsed.musicalKeywords.instrumental) }
          : {}),
        ...(parsed.musicalKeywords.slow_tempo !== undefined ? { slow_tempo: clamp01(parsed.musicalKeywords.slow_tempo) } : {}),
        ...(parsed.musicalKeywords.warm_timbre !== undefined ? { warm_timbre: clamp01(parsed.musicalKeywords.warm_timbre) } : {}),
        ...(parsed.musicalKeywords.sparse_arrangement !== undefined
          ? { sparse_arrangement: clamp01(parsed.musicalKeywords.sparse_arrangement) }
          : {}),
      },
      constraints: {
        avoid_excessive_sadness: parsed.avoidExcessiveSadness,
        avoid_high_tempo_peaks: parsed.avoidHighTempoPeaks,
        avoid_aggressive_vocals: parsed.avoidAggressiveVocals,
        instrumental_friendly: parsed.instrumentalFriendly,
      },
      mood_regulation_mode: parsed.regulationModeHint ?? 'maintain',
      engine_used: 'deterministic-rules',
      model_id: null,
      is_estimate: true,
    };

    return MusicPreferencesSchema.parse(candidate);
  }
}
