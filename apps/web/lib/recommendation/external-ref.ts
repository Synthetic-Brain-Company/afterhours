import { GEMS_DIMENSIONS } from '@afterhours/shared';
import type { PreferenceProfile } from '@/lib/ai/schemas';
import { MusicBrainzClient } from '@/lib/music/musicbrainz';
import { parseTrackTitle } from '@/lib/music/normalize';
import { resolveReferenceTrack, type ResolvedCandidate } from '@/lib/music/resolver';
import type { CandidateTrack } from './vectors';

function clamp(v: number, lo = 0, hi = 1): number {
  return Math.max(lo, Math.min(hi, v));
}

function r4(v: number): number {
  return Number(clamp(v, 0, 1).toFixed(4));
}

function abProb(
  hl: Record<string, unknown>,
  key: string,
  label: string,
  fallback = 0.5
): number {
  const node = hl[key];
  if (!node || typeof node !== 'object') return fallback;
  const all = (node as { all?: Record<string, unknown> }).all;
  if (all && typeof all[label] === 'number' && Number.isFinite(all[label])) {
    return clamp(all[label]);
  }
  return fallback;
}

function abMean(node: unknown, fallback = 0.5): number {
  if (typeof node === 'number' && Number.isFinite(node)) return node;
  if (node && typeof node === 'object') {
    const mean = (node as { mean?: unknown }).mean;
    if (typeof mean === 'number' && Number.isFinite(mean)) return mean;
  }
  return fallback;
}

const RECOGNIZED_GENRE_TAGS = new Set([
  'metal',
  'heavy metal',
  'hard rock',
  'punk',
  'rock',
  'indie rock',
  'alternative rock',
  'art rock',
  'post-rock',
  'shoegaze',
  'indie folk',
  'folk',
  'singer-songwriter',
  'chamber pop',
  'chamber folk',
  'dream pop',
  'acoustic',
  'ambient',
  'chillout',
  'downtempo',
  'trip hop',
  'electronic',
  'synthpop',
  'dance',
  'hip hop',
  'r&b',
  'soul',
  'jazz',
  'bossa nova',
  'blues',
  'classical',
  'modern classical',
  'neo-classical',
  'piano',
  'alt-country',
  'lo-fi',
  'pop',
]);

function normalizeGenreTags(rawTags: string[] | undefined): Array<{ tag: string; category: string; weight: number }> {
  const tags: Array<{ tag: string; category: string; weight: number }> = [];
  const seen = new Set<string>();
  for (const raw of rawTags ?? []) {
    const lower = raw.trim().toLowerCase();
    const mapped = lower === 'neo-classical' ? 'modern classical' : lower;
    if (RECOGNIZED_GENRE_TAGS.has(mapped) && !seen.has(mapped)) {
      seen.add(mapped);
      tags.push({ tag: mapped, category: 'genre', weight: 0.85 });
    }
  }
  return tags;
}

export function normalizeDetectedTempoBpm(
  rawBpm: number,
  energy: number,
  pAggressive: number,
  pParty: number
): number {
  if (rawBpm >= 152 && energy < 0.38 && pAggressive < 0.2 && pParty < 0.22) {
    return Number((rawBpm / 2).toFixed(2));
  }
  return Number(rawBpm.toFixed(2));
}

export function mapAcousticBrainzToCandidateTrack(opts: {
  meta: ResolvedCandidate;
  hlRoot: Record<string, unknown>;
  llRoot: Record<string, unknown>;
}): CandidateTrack | null {
  const hl = (opts.hlRoot.highlevel as Record<string, unknown> | undefined) ?? {};
  const ll = (opts.llRoot.lowlevel as Record<string, unknown> | undefined) ?? {};
  const rhythm = (opts.llRoot.rhythm as Record<string, unknown> | undefined) ?? {};

  const rawBpm = rhythm.bpm;
  if (typeof rawBpm !== 'number' || !Number.isFinite(rawBpm) || rawBpm <= 0) {
    return null;
  }

  const pAcoustic = abProb(hl, 'mood_acoustic', 'acoustic', 0.5);
  const pAggressive = abProb(hl, 'mood_aggressive', 'aggressive', 0.2);
  const pElectronic = abProb(hl, 'mood_electronic', 'electronic', 0.3);
  const pHappy = abProb(hl, 'mood_happy', 'happy', 0.5);
  const pParty = abProb(hl, 'mood_party', 'party', 0.3);
  const pRelaxed = abProb(hl, 'mood_relaxed', 'relaxed', 0.5);
  const pSad = abProb(hl, 'mood_sad', 'sad', 0.4);
  const pInstrumental = abProb(hl, 'voice_instrumental', 'instrumental', 0.2);
  const pDanceable = abProb(hl, 'danceability', 'danceable', 0.4);

  const avgLoud = abMean(ll.average_loudness, 0.5);
  const loudnessDb = Number((-22 + clamp(avgLoud) * 18).toFixed(2));
  const dynComplex = abMean(ll.dynamic_complexity, 4);
  const specCentroid = abMean(ll.spectral_centroid, 1500);
  const specComplex = abMean(ll.spectral_complexity, 3);
  const onsetRate = abMean(rhythm.onset_rate, 3);
  const beatSpread = abMean(rhythm.bpm_histogram_first_peak_spread, 0.2);

  const timbreBrightness = r4(specCentroid / 4500);
  const musicalComplexity = r4(0.55 * clamp(specComplex / 8) + 0.45 * clamp(dynComplex / 10));
  const rhythmicRegularity = r4(1 - clamp(beatSpread * 1.4));
  const energy = r4(
    0.34 * pParty +
      0.28 * pAggressive +
      0.2 * clamp(onsetRate / 7.5) +
      0.18 * (1 - pRelaxed)
  );
  const tempoBpm = normalizeDetectedTempoBpm(rawBpm, energy, pAggressive, pParty);
  const vocalIntimacy = r4((1 - pInstrumental) * (0.58 * pAcoustic + 0.42 * pRelaxed));

  const valence = r4(0.5 + 0.4 * (pHappy - psadSafe(pSad)) + 0.1 * (pRelaxed - pAggressive));
  const arousal = r4(
    0.34 * pParty + 0.28 * pAggressive + 0.2 * energy + 0.18 * (1 - pRelaxed)
  );

  const musicMellow = r4(0.45 * pRelaxed + 0.35 * pAcoustic + 0.2 * (1 - pAggressive));
  const musicUnpretentious = r4(
    0.5 * pAcoustic + 0.3 * (1 - musicalComplexity) + 0.2 * (1 - pElectronic)
  );
  const musicSophisticated = r4(
    0.5 * musicalComplexity + 0.3 * pInstrumental + 0.2 * pAcoustic
  );
  const musicIntense = r4(0.55 * pAggressive + 0.25 * energy + 0.2 * (1 - pRelaxed));
  const musicContemporary = r4(0.5 * pElectronic + 0.3 * pParty + 0.2 * pDanceable);

  const gems: Record<(typeof GEMS_DIMENSIONS)[number], number> = {
    wonder: r4(0.42 * pRelaxed + 0.28 * pAcoustic + 0.18 * (1 - pAggressive) + 0.12 * musicalComplexity),
    transcendence: r4(0.38 * pInstrumental + 0.32 * pRelaxed + 0.18 * pAcoustic + 0.12 * (1 - pParty)),
    tenderness: r4(0.44 * pAcoustic + 0.34 * pRelaxed + 0.22 * (1 - pAggressive)),
    nostalgia: r4(0.38 * pAcoustic + 0.3 * pSad + 0.22 * pRelaxed + 0.1 * (1 - pParty)),
    peacefulness: r4(0.52 * pRelaxed + 0.26 * pAcoustic + 0.22 * (1 - energy)),
    power: r4(0.48 * pAggressive + 0.32 * energy + 0.2 * pParty),
    joyful_activation: r4(0.46 * pHappy + 0.3 * pParty + 0.24 * pDanceable),
    tension: r4(0.48 * pAggressive + 0.28 * (1 - pRelaxed) + 0.24 * (1 - valence)),
    sadness: r4(0.68 * pSad + 0.18 * (1 - pHappy) + 0.14 * (1 - energy)),
  };

  const yearNorm = opts.meta.releaseYear ? clamp((opts.meta.releaseYear - 1950) / 80) : 0.5;
  const normTempo = clamp((tempoBpm - 40) / 160);
  const normLoud = clamp((loudnessDb + 30) / 30);

  return {
    id: `ext-ab-${opts.meta.id}`,
    title: opts.meta.title,
    normalizedTitle: parseTrackTitle(opts.meta.title).normalized,
    versionTag: opts.meta.versionTag,
    artistId: `ext-artist-${opts.meta.artist.toLowerCase()}`,
    artist: opts.meta.artist,
    album: opts.meta.album ?? '',
    releaseYear: opts.meta.releaseYear ?? null,
    durationMs: opts.meta.durationMs ?? null,
    isrc: opts.meta.isrc ?? null,
    spotifyTrackId: null,
    spotifyUrl: null,
    dataLicense: 'cc0-metadata-acousticbrainz',
    source: 'musicbrainz_acousticbrainz',
    labelStatus: 'machine',
    confidence: 0.62,
    tempoBpm,
    energy,
    acousticness: r4(pAcoustic),
    instrumentalness: r4(pInstrumental),
    danceability: r4(pDanceable),
    loudnessDb,
    rhythmicRegularity,
    musicalComplexity,
    vocalIntimacy,
    timbreBrightness,
    musicMellow,
    musicUnpretentious,
    musicSophisticated,
    musicIntense,
    musicContemporary,
    valence,
    arousal,
    gems,
    emotionVector: [valence, arousal, ...GEMS_DIMENSIONS.map((d) => gems[d])],
    musicalVector: [
      r4(normTempo),
      energy,
      r4(pAcoustic),
      r4(pInstrumental),
      r4(pDanceable),
      r4(normLoud),
      rhythmicRegularity,
      musicalComplexity,
      vocalIntimacy,
      timbreBrightness,
      musicMellow,
      musicUnpretentious,
      musicSophisticated,
      musicIntense,
      musicContemporary,
      r4(yearNorm),
    ],
    lyricalVector: null,
    tags: normalizeGenreTags(opts.meta.tags),
  };
}

function psadSafe(v: number): number {
  return Number.isFinite(v) ? v : 0.4;
}

export function buildExternalMetadataCandidateTrack(
  meta: ResolvedCandidate,
  profile?: PreferenceProfile | null
): CandidateTrack {
  const tags = normalizeGenreTags(meta.tags);
  const tagSet = new Set(tags.map((t) => t.tag));

  const isHeavy =
    tagSet.has('metal') ||
    tagSet.has('heavy metal') ||
    tagSet.has('hard rock') ||
    tagSet.has('punk');
  const isElectronic =
    tagSet.has('electronic') ||
    tagSet.has('synthpop') ||
    tagSet.has('dance') ||
    tagSet.has('trip hop');
  const isAmbientOrClassical =
    tagSet.has('ambient') ||
    tagSet.has('classical') ||
    tagSet.has('modern classical') ||
    tagSet.has('piano');
  const isFolk =
    tagSet.has('folk') ||
    tagSet.has('indie folk') ||
    tagSet.has('acoustic') ||
    tagSet.has('singer-songwriter');

  const de = profile?.desired_emotions;
  const mp = profile?.musical_preferences;

  const valence = r4(de?.valence ?? (isHeavy ? 0.34 : isAmbientOrClassical ? 0.48 : 0.5));
  const arousal = r4(
    de?.arousal ?? (isHeavy ? 0.82 : isElectronic ? 0.68 : isAmbientOrClassical ? 0.24 : isFolk ? 0.34 : 0.46)
  );
  const energy = r4(mp?.energy ?? arousal);
  const acousticness = r4(
    mp?.acoustic ?? (isFolk ? 0.86 : isHeavy || isElectronic ? 0.08 : isAmbientOrClassical ? 0.72 : 0.45)
  );
  const instrumentalness = r4(
    mp?.instrumental ?? (isAmbientOrClassical ? 0.82 : 0.22)
  );
  const tempoBpm = isHeavy ? 132 : isElectronic ? 122 : isFolk ? 86 : isAmbientOrClassical ? 78 : 104;
  const musicIntense = r4(mp?.intense ?? (isHeavy ? 0.86 : 0.32));
  const musicContemporary = r4(mp?.electronic ?? (isElectronic ? 0.88 : isFolk ? 0.2 : 0.5));
  const musicMellow = r4(1 - 0.55 * energy - 0.35 * musicIntense);

  const gems: Record<(typeof GEMS_DIMENSIONS)[number], number> = {
    wonder: r4(de?.wonder ?? (isAmbientOrClassical || isFolk ? 0.65 : 0.45)),
    transcendence: r4(de?.transcendence ?? (isAmbientOrClassical ? 0.7 : 0.42)),
    tenderness: r4(de?.tenderness ?? (isFolk ? 0.74 : isHeavy ? 0.14 : 0.48)),
    nostalgia: r4(de?.nostalgia ?? (isFolk ? 0.76 : 0.46)),
    peacefulness: r4(de?.peacefulness ?? (isAmbientOrClassical || isFolk ? 0.72 : isHeavy ? 0.12 : 0.45)),
    power: r4(de?.power ?? (isHeavy ? 0.88 : 0.35)),
    joyful_activation: r4(de?.joyful_activation ?? (isElectronic ? 0.62 : 0.4)),
    tension: r4(de?.tension ?? (isHeavy ? 0.78 : 0.28)),
    sadness: r4(de?.sadness ?? 0.35),
  };

  const yearNorm = meta.releaseYear ? clamp((meta.releaseYear - 1950) / 80) : 0.6;

  return {
    id: `ext-mb-${meta.id}`,
    title: meta.title,
    normalizedTitle: parseTrackTitle(meta.title).normalized,
    versionTag: meta.versionTag,
    artistId: `ext-artist-${meta.artist.toLowerCase()}`,
    artist: meta.artist,
    album: meta.album ?? '',
    releaseYear: meta.releaseYear ?? null,
    durationMs: meta.durationMs ?? null,
    isrc: meta.isrc ?? null,
    spotifyTrackId: null,
    spotifyUrl: null,
    dataLicense: 'cc0-musicbrainz-metadata',
    source: 'musicbrainz',
    labelStatus: 'estimated',
    confidence: Number((meta.confidence * 0.75).toFixed(2)),
    tempoBpm,
    energy,
    acousticness,
    instrumentalness,
    danceability: isElectronic ? 0.76 : 0.42,
    loudnessDb: isHeavy ? -6 : isAmbientOrClassical ? -16 : -11,
    rhythmicRegularity: isElectronic ? 0.82 : 0.56,
    musicalComplexity: isAmbientOrClassical ? 0.7 : 0.52,
    vocalIntimacy: isFolk ? 0.72 : isHeavy ? 0.12 : 0.35,
    timbreBrightness: isHeavy ? 0.62 : 0.48,
    musicMellow,
    musicUnpretentious: isFolk ? 0.76 : 0.45,
    musicSophisticated: isAmbientOrClassical ? 0.76 : 0.52,
    musicIntense,
    musicContemporary,
    valence,
    arousal,
    gems,
    emotionVector: [valence, arousal, ...GEMS_DIMENSIONS.map((d) => gems[d])],
    musicalVector: [
      r4((tempoBpm - 40) / 160),
      energy,
      acousticness,
      instrumentalness,
      isElectronic ? 0.76 : 0.42,
      0.62,
      isElectronic ? 0.82 : 0.56,
      isAmbientOrClassical ? 0.7 : 0.52,
      isFolk ? 0.72 : isHeavy ? 0.12 : 0.35,
      isHeavy ? 0.62 : 0.48,
      musicMellow,
      isFolk ? 0.76 : 0.45,
      isAmbientOrClassical ? 0.76 : 0.52,
      musicIntense,
      musicContemporary,
      r4(yearNorm),
    ],
    lyricalVector: null,
    tags,
  };
}

/**
 * Fallback Stage-2 lookup when the visitor names a real track outside our 940-track Neon archive.
 * Queries MusicBrainz once; if high-confidence matched, optionally enriches via AcousticBrainz CC0 dumps.
 */
export async function resolveExternalReferenceTrack(opts: {
  title: string;
  artist?: string | null;
  profile?: PreferenceProfile | null;
  fetchImpl?: typeof fetch;
}): Promise<CandidateTrack | null> {
  const cleanTitle = opts.title.trim();
  if (cleanTitle.length < 2) return null;

  try {
    const mbClient = new MusicBrainzClient({
      minIntervalMs: 0,
      fetchImpl: opts.fetchImpl,
    });
    const res = await resolveReferenceTrack({
      title: cleanTitle,
      artist: opts.artist,
      musicBrainz: mbClient,
    });

    if (res.status !== 'matched') {
      return null;
    }

    const match = res.match;
    const siblingMatches = res.candidates.filter(
      (c) =>
        c.versionTag === match.versionTag &&
        c.title.toLowerCase() === match.title.toLowerCase() &&
        c.artist.toLowerCase() === match.artist.toLowerCase()
    );
    const mergedTags = [
      ...new Set(siblingMatches.flatMap((c) => c.tags ?? [])),
    ];
    const enrichedMatch: ResolvedCandidate = {
      ...match,
      tags: mergedTags.length > 0 ? mergedTags : match.tags,
    };
    const lookupIds = [...new Set([match.id, ...siblingMatches.map((c) => c.id)])].slice(0, 4);
    const f = opts.fetchImpl ?? fetch;

    try {
      const idsParam = encodeURIComponent(lookupIds.join(';'));
      const [hlRes, llRes] = await Promise.all([
        f(
          `https://acousticbrainz.org/api/v1/high-level?recording_ids=${idsParam}`,
          { signal: AbortSignal.timeout(2_500) }
        ),
        f(
          `https://acousticbrainz.org/api/v1/low-level?recording_ids=${idsParam}`,
          { signal: AbortSignal.timeout(2_500) }
        ),
      ]);

      if (hlRes.ok && llRes.ok) {
        const hlJson = (await hlRes.json()) as Record<string, { '0'?: Record<string, unknown> }>;
        const llJson = (await llRes.json()) as Record<string, { '0'?: Record<string, unknown> }>;
        for (const mbid of lookupIds) {
          const hlZero = hlJson[mbid]?.['0'];
          const llZero = llJson[mbid]?.['0'];
          if (hlZero && llZero) {
            const abMapped = mapAcousticBrainzToCandidateTrack({
              meta: { ...enrichedMatch, id: mbid },
              hlRoot: hlZero,
              llRoot: llZero,
            });
            if (abMapped) return abMapped;
          }
        }
      }
    } catch {
      // Non-fatal: AcousticBrainz archived pre-2022 recordings only.
    }

    return buildExternalMetadataCandidateTrack(enrichedMatch, opts.profile);
  } catch {
    return null;
  }
}
