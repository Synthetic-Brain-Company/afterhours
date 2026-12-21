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

    // Unmentioned emotions stay at a genuinely neutral baseline (0.28),
    // while explicitly expressed ones jump clearly to 0.74–0.95.
    const scores: Record<string, number> = {};
    for (const dim of GEMS_DIMENSIONS) {
      scores[dim] = parsed.emotionKeywords[dim] ?? 0.28;
    }

    // Derive Russell (1980) valence & arousal carefully without acoustic bias.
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
      emotion_scores: {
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
      },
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

    return MusicPreferencesSchema.parse(candidate);
  }
}
