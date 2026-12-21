import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(webRoot, '../..');

function transpileToDataUrl(absPath, cache = new Map()) {
  if (cache.has(absPath)) return cache.get(absPath);

  const source = readFileSync(absPath, 'utf8');
  let js = ts.transpileModule(source, {
    fileName: absPath,
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
    },
  }).outputText;

  js = js.replace(/(from\s+['"])([^'"]+)(['"])/g, (full, pre, spec, post) => {
    if (spec === '@afterhours/shared') {
      return `${pre}${transpileToDataUrl(path.join(repoRoot, 'packages/shared/src/index.ts'), cache)}${post}`;
    }
    if (spec.startsWith('@/')) {
      const target = path.join(webRoot, spec.slice(2));
      return `${pre}${transpileToDataUrl(target.endsWith('.ts') ? target : `${target}.ts`, cache)}${post}`;
    }
    if (spec.startsWith('.')) {
      const target = path.resolve(path.dirname(absPath), spec.endsWith('.ts') ? spec : `${spec}.ts`);
      return `${pre}${transpileToDataUrl(target, cache)}${post}`;
    }
    return full;
  });

  const url = `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`;
  cache.set(absPath, url);
  return url;
}

const cache = new Map();
const vectorsMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/recommendation/vectors.ts'), cache));
const rankMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/recommendation/rank.ts'), cache));
const diversityMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/recommendation/diversity.ts'), cache));
const sequenceMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/recommendation/sequence.ts'), cache));
const extRefMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/recommendation/external-ref.ts'), cache));

function makeTrack(overrides) {
  const valence = overrides.valence ?? 0.45;
  const arousal = overrides.arousal ?? 0.35;
  const sadness = overrides.sadness ?? 0.35;
  const nostalgia = overrides.nostalgia ?? 0.85;
  const tenderness = overrides.tenderness ?? 0.8;
  const peacefulness = overrides.peacefulness ?? 0.72;
  const tempoBpm = overrides.tempoBpm ?? 80;
  const acousticness = overrides.acousticness ?? 0.85;
  const energy = overrides.energy ?? 0.32;
  const gems = {
    wonder: overrides.wonder ?? 0.65,
    transcendence: 0.5,
    tenderness,
    nostalgia,
    peacefulness,
    power: overrides.power ?? 0.15,
    joyful_activation: overrides.joyful_activation ?? 0.28,
    tension: overrides.tension ?? 0.15,
    sadness,
  };
  const emotionVector = [
    valence,
    arousal,
    gems.wonder,
    gems.transcendence,
    gems.tenderness,
    gems.nostalgia,
    gems.peacefulness,
    gems.power,
    gems.joyful_activation,
    gems.tension,
    gems.sadness,
  ];
  const musicalVector = [
    (tempoBpm - 40) / 160,
    energy,
    acousticness,
    overrides.instrumentalness ?? 0.05,
    0.45,
    0.6,
    0.58,
    overrides.musicalComplexity ?? 0.58,
    overrides.vocalIntimacy ?? 0.88,
    0.45,
    0.85,
    0.72,
    0.62,
    0.15,
    0.28,
    0.8,
  ];
  return {
    id: overrides.id,
    title: overrides.title,
    normalizedTitle: overrides.title.toLowerCase(),
    versionTag: overrides.versionTag ?? 'original',
    artistId: overrides.artistId,
    artist: overrides.artist,
    album: 'Album',
    releaseYear: 2018,
    durationMs: 220000,
    isrc: overrides.isrc ?? null,
    spotifyTrackId: null,
    spotifyUrl: null,
    dataLicense: 'test',
    source: 'test',
    labelStatus: 'human',
    confidence: 0.8,
    tempoBpm,
    energy,
    acousticness,
    instrumentalness: overrides.instrumentalness ?? 0.05,
    danceability: 0.45,
    loudnessDb: -12,
    rhythmicRegularity: 0.58,
    musicalComplexity: overrides.musicalComplexity ?? 0.58,
    vocalIntimacy: overrides.vocalIntimacy ?? 0.88,
    timbreBrightness: 0.45,
    musicMellow: 0.85,
    musicUnpretentious: 0.72,
    musicSophisticated: 0.62,
    musicIntense: overrides.musicIntense ?? 0.15,
    musicContemporary: 0.28,
    valence,
    arousal,
    gems,
    emotionVector,
    musicalVector,
    lyricalVector: null,
    tags: overrides.tags ?? [{ tag: 'indie folk', category: 'genre', weight: 0.9 }],
  };
}

const CATALOGUE = [
  makeTrack({ id: 't1', title: 'Long Blue Light', artistId: 'a1', artist: 'Leif Vollebekk', valence: 0.41, arousal: 0.34, sadness: 0.44, tempoBpm: 76 }),
  makeTrack({ id: 't2', title: 'Elegy', artistId: 'a1', artist: 'Leif Vollebekk', valence: 0.39, arousal: 0.31, sadness: 0.48, tempoBpm: 72 }),
  makeTrack({ id: 't3', title: 'Long Blue Light (Live)', artistId: 'a1', artist: 'Leif Vollebekk', versionTag: 'live', valence: 0.42, arousal: 0.36, sadness: 0.44, tempoBpm: 77 }),
  makeTrack({ id: 't4', title: 'Holocene', artistId: 'a2', artist: 'Bon Iver', valence: 0.46, arousal: 0.39, sadness: 0.38, tempoBpm: 74 }),
  makeTrack({ id: 't5', title: 'Mystery of Love', artistId: 'a3', artist: 'Sufjan Stevens', valence: 0.58, arousal: 0.38, sadness: 0.29, tempoBpm: 106 }),
  makeTrack({ id: 't6', title: 'Bloom', artistId: 'a4', artist: 'The Paper Kites', valence: 0.66, arousal: 0.33, sadness: 0.16, tempoBpm: 88 }),
  makeTrack({ id: 't7', title: 'Heavy Lament', artistId: 'a5', artist: 'Artist Five', valence: 0.18, arousal: 0.22, sadness: 0.88, tempoBpm: 62 }),
  makeTrack({ id: 't8', title: 'Fast Club', artistId: 'a6', artist: 'Artist Six', valence: 0.72, arousal: 0.86, sadness: 0.08, tempoBpm: 132, acousticness: 0.1, energy: 0.85, musicIntense: 0.8, tags: [{ tag: 'indie folk', category: 'genre', weight: 0.9 }] }),
];

test('rankCandidates enforces negative constraints and renormalizes without lyrical vector', () => {
  const prefs = vectorsMod.buildPreferenceVectors({
    moodTags: ['nostalgia', 'dreamy'],
    regulationMode: 'maintain',
    constraints: {
      avoidExcessiveSadness: true,
      avoidHighTempoPeaks: true,
      instrumentalFriendly: false,
    },
    referenceTrack: CATALOGUE[0],
  });

  const ranked = rankMod.rankCandidates({
    candidates: CATALOGUE,
    preferences: prefs,
    referenceTrackId: 't1',
    referenceArtistId: 'a1',
  });

  assert.equal(ranked.some((r) => r.track.id === 't7'), false, 'sadness > 0.52 must be excluded');
  assert.equal(ranked.some((r) => r.track.id === 't8'), false, 'tempo > 110 must be excluded');
  assert.ok(ranked.every((r) => r.score >= 0 && r.score <= 1));
  assert.ok(ranked.every((r) => r.breakdown.lyrical === null));
});

test('diversifyCandidates enforces max 1 track per artist and deduplicates titles', () => {
  const prefs = vectorsMod.buildPreferenceVectors({
    moodTags: ['nostalgia'],
    regulationMode: 'maintain',
    constraints: { avoidExcessiveSadness: true, avoidHighTempoPeaks: true, instrumentalFriendly: false },
    referenceTrack: CATALOGUE[0],
  });
  const ranked = rankMod.rankCandidates({
    candidates: CATALOGUE,
    preferences: prefs,
    referenceTrackId: 't1',
    referenceArtistId: 'a1',
  });
  const diversified = diversityMod.diversifyCandidates(ranked, {
    targetCount: 4,
    maxPerArtist: 1,
    keepReferenceId: 't1',
  });

  const artistIds = diversified.map((d) => d.track.artistId);
  assert.equal(new Set(artistIds).size, diversified.length);
  assert.equal(diversified[0].track.id, 't1');
});

test('sequencePlaylist builds smooth ascending valence arc in change mode', () => {
  const prefs = vectorsMod.buildPreferenceVectors({
    moodTags: ['nostalgia', 'peacefulness'],
    regulationMode: 'change',
    constraints: { avoidExcessiveSadness: true, avoidHighTempoPeaks: true, instrumentalFriendly: false },
    referenceTrack: CATALOGUE[0],
  });
  const ranked = rankMod.rankCandidates({
    candidates: CATALOGUE,
    preferences: prefs,
    referenceTrackId: 't1',
    referenceArtistId: 'a1',
  });
  const diverse = diversityMod.diversifyCandidates(ranked, { targetCount: 4, maxPerArtist: 1 });
  const { sequenced, metrics } = sequenceMod.sequencePlaylist(diverse, 'change', 't1');

  assert.equal(sequenced[0].track.id, 't1');
  assert.ok(
    sequenced[sequenced.length - 1].track.valence > sequenced[0].track.valence,
    'change mode should finish at higher valence than anchor'
  );
  assert.ok(metrics.coherenceScore >= 0.5);
  assert.equal(metrics.artistDiversityRatio, 1);
});

test('hybrid engine outperforms genre-only baseline on emotional fit and constraint adherence', () => {
  const prefs = vectorsMod.buildPreferenceVectors({
    moodTags: ['nostalgia', 'tenderness'],
    regulationMode: 'maintain',
    constraints: { avoidExcessiveSadness: true, avoidHighTempoPeaks: true, instrumentalFriendly: false },
    referenceTrack: CATALOGUE[0],
  });

  const hybridRanked = rankMod.rankCandidates({
    candidates: CATALOGUE,
    preferences: prefs,
    referenceTrackId: 't1',
    referenceArtistId: 'a1',
  });
  const hybridPick = diversityMod.diversifyCandidates(hybridRanked, { targetCount: 4, maxPerArtist: 1 });
  const baselinePick = rankMod.rankGenreBaseline({
    candidates: CATALOGUE,
    targetGenres: ['indie folk'],
    limit: 4,
  });

  const avgEmo = (tracks) =>
    tracks.reduce((sum, t) => sum + vectorsMod.cosineSimilarity(prefs.emotionVector, t.emotionVector), 0) /
    tracks.length;

  const violations = (tracks) =>
    tracks.filter((t) => t.gems.sadness > 0.52 || t.tempoBpm > 110).length;

  const hybridEmo = avgEmo(hybridPick.map((p) => p.track));
  const baseEmo = avgEmo(baselinePick);
  const hybridViolations = violations(hybridPick.map((p) => p.track));
  const baseViolations = violations(baselinePick);

  assert.ok(hybridEmo > baseEmo, `expected hybrid emotional fit (${hybridEmo.toFixed(3)}) > baseline (${baseEmo.toFixed(3)})`);
  assert.equal(hybridViolations, 0);
  assert.ok(baseViolations >= 1, 'genre baseline fails to respect sadness/tempo negative constraints');
});

// ---- Regression tests for the 4 root-caused ranking bugs ----

test('regression 1: DiscoveryExperience starts with zero hidden mood tags or sadness caps', () => {
  const studio = readFileSync(path.join(webRoot, 'components/discovery-studio.tsx'), 'utf8');
  assert.match(studio, /moodTags:\s*\[\]/, 'initial draft must have empty moodTags');
  assert.match(
    studio,
    /avoidExcessiveSadness:\s*false/,
    'initial draft must not enable avoidExcessiveSadness by default'
  );
  assert.match(
    studio,
    /avoidHighTempoPeaks:\s*false/,
    'initial draft must not enable avoidHighTempoPeaks by default'
  );
});

test('regression 2: musicalVector adapts dynamically for metal/electronic vs folk/ambient', () => {
  const metalPrefs = vectorsMod.buildPreferenceVectors({
    moodTags: [],
    regulationMode: 'match',
    constraints: { avoidExcessiveSadness: false, avoidHighTempoPeaks: false, instrumentalFriendly: false },
    profile: {
      reference_track: null,
      reference_artists: [],
      genre_hints: ['metal', 'rock'],
      desired_emotions: { power: 0.92, tension: 0.85, arousal: 0.9, valence: 0.4, sadness: 0.2 },
      musical_preferences: { fast_tempo: 0.9, intense: 0.95, acoustic: 0.06, energy: 0.92 },
      constraints: {
        avoid_excessive_sadness: false,
        avoid_high_tempo_peaks: false,
        avoid_aggressive_vocals: false,
        instrumental_friendly: false,
      },
      mood_regulation_mode: 'match',
      summary: 'fast intense metal workout',
    },
  });

  const ambientPrefs = vectorsMod.buildPreferenceVectors({
    moodTags: [],
    regulationMode: 'match',
    constraints: { avoidExcessiveSadness: false, avoidHighTempoPeaks: false, instrumentalFriendly: false },
    profile: {
      reference_track: null,
      reference_artists: [],
      genre_hints: ['ambient'],
      desired_emotions: { peacefulness: 0.95, transcendence: 0.82, arousal: 0.14, valence: 0.56 },
      musical_preferences: { instrumental: 0.92, slow_tempo: 0.88, energy: 0.14 },
      constraints: {
        avoid_excessive_sadness: false,
        avoid_high_tempo_peaks: false,
        avoid_aggressive_vocals: false,
        instrumental_friendly: true,
      },
      mood_regulation_mode: 'match',
      summary: 'peaceful ambient music',
    },
  });

  // Musical vector indices: [0:tempo, 1:energy, 2:acoustic, 3:instr, ..., 10:mellow, ..., 13:intense]
  assert.ok(metalPrefs.musicalVector[1] > 0.8, 'metal energy must be high');
  assert.ok(metalPrefs.musicalVector[2] < 0.2, 'metal acousticness must be low');
  assert.ok(metalPrefs.musicalVector[13] > 0.8, 'metal intensity must be high');
  assert.ok(ambientPrefs.musicalVector[1] < 0.3, 'ambient energy must be low');
  assert.ok(ambientPrefs.musicalVector[3] > 0.75, 'ambient instrumentalness must be high');
  assert.ok(ambientPrefs.musicalVector[10] > 0.75, 'ambient mellow must be high');
});

test('regression 3: retrieve.ts fetches resolved reference track directly by ID, not pgvector top-100', () => {
  const retrieveSrc = readFileSync(path.join(webRoot, 'lib/recommendation/retrieve.ts'), 'utf8');
  assert.match(retrieveSrc, /export async function fetchTrackByIdFromNeon/);
  assert.match(retrieveSrc, /WHERE t\.id = \$1::uuid/);
  assert.equal(
    retrieveSrc.includes('emotionVector: new Array(11).fill(0.5)'),
    false,
    'findReferenceTrackInNeon must not depend on a [0.5,...] pgvector top-100 scan'
  );
});

test('regression 4: weighted calibrated ranker separates opposite moods without acoustic dev-seed bias', () => {
  const metalTrack = makeTrack({
    id: 'm1',
    title: 'Iron Riff',
    artistId: 'am',
    artist: 'Metal Band',
    valence: 0.42,
    arousal: 0.9,
    sadness: 0.2,
    nostalgia: 0.1,
    tenderness: 0.05,
    peacefulness: 0.05,
    power: 0.95,
    tension: 0.85,
    tempoBpm: 162,
    energy: 0.92,
    acousticness: 0.04,
    musicIntense: 0.95,
    vocalIntimacy: 0.15,
    tags: [{ tag: 'rock', category: 'genre', weight: 0.9 }],
  });
  metalTrack.musicalVector[10] = 0.08;
  metalTrack.musicalVector[13] = 0.95;

  const pool = [...CATALOGUE, metalTrack];
  const metalPrefs = vectorsMod.buildPreferenceVectors({
    moodTags: [],
    regulationMode: 'match',
    constraints: { avoidExcessiveSadness: false, avoidHighTempoPeaks: false, instrumentalFriendly: false },
    profile: {
      reference_track: null,
      reference_artists: [],
      genre_hints: ['metal', 'rock'],
      desired_emotions: { power: 0.95, tension: 0.85, arousal: 0.9, valence: 0.4 },
      musical_preferences: { fast_tempo: 0.9, intense: 0.95, acoustic: 0.05, energy: 0.92 },
      constraints: {
        avoid_excessive_sadness: false,
        avoid_high_tempo_peaks: false,
        avoid_aggressive_vocals: false,
        instrumental_friendly: false,
      },
      mood_regulation_mode: 'match',
      summary: 'fast intense metal',
    },
  });
  const rankedMetal = rankMod.rankCandidates({ candidates: pool, preferences: metalPrefs });
  assert.equal(rankedMetal[0].track.id, 'm1', 'metal track must rank #1 for metal query');
  assert.ok(rankedMetal[0].score - rankedMetal[rankedMetal.length - 1].score > 0.35);
});

test('external fallback normalizes double-time BPM on low-energy acoustic tracks only', () => {
  assert.equal(extRefMod.normalizeDetectedTempoBpm(184.6, 0.11, 0.05, 0.06), 92.3);
  assert.equal(extRefMod.normalizeDetectedTempoBpm(178.2, 0.08, 0.03, 0.05), 89.1);
  // Fast intense metal/punk must keep its true fast tempo
  assert.equal(extRefMod.normalizeDetectedTempoBpm(168.0, 0.88, 0.91, 0.45), 168.0);
});

test('resolveExternalReferenceTrack enriches via MusicBrainz + AcousticBrainz and builds vector cleanly', async () => {
  const mockFetch = async (url) => {
    const u = String(url);
    if (u.includes('musicbrainz.org')) {
      return new Response(
        JSON.stringify({
          recordings: [
            {
              id: 'mb-1111',
              score: 98,
              title: 'Holocene',
              length: 336000,
              tags: [{ count: 10, name: 'indie folk' }, { count: 4, name: 'acoustic' }],
              'artist-credit': [{ name: 'Bon Iver', artist: { id: 'a-bon', name: 'Bon Iver' } }],
              releases: [{ title: 'Bon Iver', date: '2011-06-17' }],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('acousticbrainz.org/api/v1/high-level')) {
      return new Response(
        JSON.stringify({
          'mb-1111': {
            0: {
              highlevel: {
                mood_acoustic: { all: { acoustic: 0.91 } },
                mood_aggressive: { all: { aggressive: 0.04 } },
                mood_electronic: { all: { electronic: 0.12 } },
                mood_happy: { all: { happy: 0.45 } },
                mood_party: { all: { party: 0.08 } },
                mood_relaxed: { all: { relaxed: 0.82 } },
                mood_sad: { all: { sad: 0.46 } },
                voice_instrumental: { all: { instrumental: 0.18 } },
                danceability: { all: { danceable: 0.3 } },
              },
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        'mb-1111': {
          0: {
            lowlevel: {
              average_loudness: { mean: 0.38 },
              dynamic_complexity: { mean: 4.5 },
              spectral_centroid: { mean: 1200 },
              spectral_complexity: { mean: 3.2 },
            },
            rhythm: {
              bpm: 148.0,
              onset_rate: { mean: 2.1 },
              bpm_histogram_first_peak_spread: { mean: 0.25 },
            },
          },
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const resolved = await extRefMod.resolveExternalReferenceTrack({
    title: 'Holocene',
    artist: 'Bon Iver',
    fetchImpl: mockFetch,
  });

  assert.ok(resolved);
  assert.equal(resolved.source, 'musicbrainz_acousticbrainz');
  assert.equal(resolved.tempoBpm, 148);
  assert.ok(resolved.acousticness >= 0.9);
  assert.equal(resolved.tags[0].tag, 'indie folk');
  assert.equal(resolved.emotionVector.length, 11);
  assert.equal(resolved.musicalVector.length, 16);
});

test('resolveExternalReferenceTrack falls back cleanly when AcousticBrainz has no dump for MB recording', async () => {
  const mockFetch = async (url) => {
    const u = String(url);
    if (u.includes('musicbrainz.org')) {
      return new Response(
        JSON.stringify({
          recordings: [
            {
              id: 'mb-2222',
              score: 96,
              title: 'Blackwater Park',
              length: 728000,
              tags: [{ count: 12, name: 'metal' }],
              'artist-credit': [{ name: 'Opeth', artist: { id: 'a-opeth', name: 'Opeth' } }],
            },
          ],
        }),
        { status: 200 }
      );
    }
    return new Response(null, { status: 404 });
  };

  const resolved = await extRefMod.resolveExternalReferenceTrack({
    title: 'Blackwater Park',
    artist: 'Opeth',
    fetchImpl: mockFetch,
  });

  assert.ok(resolved);
  assert.equal(resolved.source, 'musicbrainz');
  assert.equal(resolved.tags[0].tag, 'metal');
  assert.ok(resolved.energy > 0.7);
  assert.ok(resolved.acousticness < 0.2);
});

test('regression 5: retrieve.ts rejects wrong-artist covers and raw prompt substring hijacks', () => {
  const retrieveSrc = readFileSync(path.join(webRoot, 'lib/recommendation/retrieve.ts'), 'utf8');
  assert.equal(
    retrieveSrc.includes('lower.includes(r.normalized_title)'),
    false,
    'findReferenceTrackInNeon must not hijack unrelated words like "nothing" or "dream"'
  );
  assert.match(retrieveSrc, /isArtistMatch/);
  assert.match(retrieveSrc, /findReferenceTrackInLayerA/);
});

test('rankCandidates prioritizes matching language, country, and release decade when expressed', () => {
  const jpTrack = makeTrack({
    id: 'jp1',
    title: 'Plastic City',
    artistId: 'ajp',
    artist: 'City Pop Artist',
    tags: [{ tag: 'city pop', category: 'genre', weight: 0.9 }],
  });
  jpTrack.language = 'ja';
  jpTrack.artistCountry = 'JP';
  jpTrack.releaseYear = 1979;

  const usTrack = makeTrack({
    id: 'us1',
    title: 'Generic Folk',
    artistId: 'aus',
    artist: 'US Artist',
    tags: [{ tag: 'folk', category: 'genre', weight: 0.9 }],
  });
  usTrack.language = 'en';
  usTrack.artistCountry = 'US';
  usTrack.releaseYear = 2018;

  const prefs = vectorsMod.buildPreferenceVectors({
    moodTags: [],
    regulationMode: 'match',
    constraints: { avoidExcessiveSadness: false, avoidHighTempoPeaks: false, instrumentalFriendly: false },
    profile: {
      reference_track: null,
      reference_artists: [],
      genre_hints: ['city pop'],
      language_hints: ['ja'],
      country_hints: ['JP'],
      era_decade: 1970,
      desired_emotions: { joyful_activation: 0.72, valence: 0.68, arousal: 0.62 },
      musical_preferences: {},
      constraints: {
        avoid_excessive_sadness: false,
        avoid_high_tempo_peaks: false,
        avoid_aggressive_vocals: false,
        instrumental_friendly: false,
      },
      mood_regulation_mode: 'match',
      summary: '1970s Japanese city pop',
    },
  });

  const ranked = rankMod.rankCandidates({ candidates: [usTrack, jpTrack], preferences: prefs });
  assert.equal(ranked[0].track.id, 'jp1');
  assert.ok(ranked[0].score > ranked[1].score + 0.15);
});
