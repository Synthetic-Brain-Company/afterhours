import { eq, and } from 'drizzle-orm';
import { getDb, schema } from './index';
import { normalizeText, parseTrackTitle } from '../music/normalize';

/**
 * Development seed catalogue (12 real recordings with curated illustrative feature vectors).
 * Clearly marked data_license = 'dev-seed', label_status = 'human', source = 'curated-dev-seed'.
 * No Spotify track IDs or URLs are invented; those resolve only via official Spotify API in Phase 6.
 */
interface SeedTrack {
  title: string;
  artist: string;
  album: string;
  releaseYear: number;
  durationMs: number;
  language: string;
  tempoBpm: number;
  energy: number;
  acousticness: number;
  instrumentalness: number;
  danceability: number;
  loudnessDb: number;
  rhythmicRegularity: number;
  musicalComplexity: number;
  vocalIntimacy: number;
  timbreBrightness: number;
  music: [number, number, number, number, number]; // mellow, unpretentious, sophisticated, intense, contemporary
  valence: number;
  arousal: number;
  gems: [number, number, number, number, number, number, number, number, number]; // wonder, transcendence, tenderness, nostalgia, peacefulness, power, joyful_activation, tension, sadness
  tags: Array<{ tag: string; category: 'genre' | 'mood' | 'instrument'; weight: number }>;
}

const SEED_TRACKS: SeedTrack[] = [
  {
    title: 'Long Blue Light',
    artist: 'Leif Vollebekk',
    album: 'New Ways',
    releaseYear: 2019,
    durationMs: 231000,
    language: 'en',
    tempoBpm: 76,
    energy: 0.34,
    acousticness: 0.82,
    instrumentalness: 0.08,
    danceability: 0.42,
    loudnessDb: -11.4,
    rhythmicRegularity: 0.56,
    musicalComplexity: 0.58,
    vocalIntimacy: 0.92,
    timbreBrightness: 0.38,
    music: [0.88, 0.72, 0.56, 0.14, 0.32],
    valence: 0.41,
    arousal: 0.34,
    gems: [0.64, 0.52, 0.84, 0.91, 0.72, 0.16, 0.22, 0.18, 0.44],
    tags: [
      { tag: 'indie folk', category: 'genre', weight: 0.95 },
      { tag: 'nostalgic', category: 'mood', weight: 0.92 },
      { tag: 'dreamy', category: 'mood', weight: 0.86 },
      { tag: 'acoustic guitar', category: 'instrument', weight: 0.8 },
    ],
  },
  {
    title: 'Elegy',
    artist: 'Leif Vollebekk',
    album: 'Twin Solitude',
    releaseYear: 2017,
    durationMs: 249000,
    language: 'en',
    tempoBpm: 72,
    energy: 0.29,
    acousticness: 0.86,
    instrumentalness: 0.05,
    danceability: 0.36,
    loudnessDb: -12.6,
    rhythmicRegularity: 0.5,
    musicalComplexity: 0.54,
    vocalIntimacy: 0.94,
    timbreBrightness: 0.34,
    music: [0.9, 0.76, 0.52, 0.1, 0.26],
    valence: 0.39,
    arousal: 0.31,
    gems: [0.58, 0.48, 0.86, 0.88, 0.74, 0.12, 0.18, 0.2, 0.48],
    tags: [
      { tag: 'indie folk', category: 'genre', weight: 0.95 },
      { tag: 'intimate', category: 'mood', weight: 0.9 },
      { tag: 'piano', category: 'instrument', weight: 0.72 },
    ],
  },
  {
    title: 'Holocene',
    artist: 'Bon Iver',
    album: 'Bon Iver, Bon Iver',
    releaseYear: 2011,
    durationMs: 336000,
    language: 'en',
    tempoBpm: 74,
    energy: 0.4,
    acousticness: 0.84,
    instrumentalness: 0.12,
    danceability: 0.38,
    loudnessDb: -10.8,
    rhythmicRegularity: 0.52,
    musicalComplexity: 0.74,
    vocalIntimacy: 0.8,
    timbreBrightness: 0.46,
    music: [0.85, 0.62, 0.76, 0.2, 0.28],
    valence: 0.46,
    arousal: 0.39,
    gems: [0.82, 0.74, 0.78, 0.89, 0.69, 0.24, 0.26, 0.22, 0.38],
    tags: [
      { tag: 'indie folk', category: 'genre', weight: 0.92 },
      { tag: 'wonder', category: 'mood', weight: 0.84 },
      { tag: 'nostalgic', category: 'mood', weight: 0.88 },
    ],
  },
  {
    title: 'Rivers and Roads',
    artist: 'The Head and the Heart',
    album: 'The Head and the Heart',
    releaseYear: 2011,
    durationMs: 284000,
    language: 'en',
    tempoBpm: 80,
    energy: 0.48,
    acousticness: 0.76,
    instrumentalness: 0.02,
    danceability: 0.48,
    loudnessDb: -9.5,
    rhythmicRegularity: 0.64,
    musicalComplexity: 0.5,
    vocalIntimacy: 0.74,
    timbreBrightness: 0.52,
    music: [0.76, 0.84, 0.44, 0.26, 0.36],
    valence: 0.51,
    arousal: 0.46,
    gems: [0.62, 0.56, 0.76, 0.86, 0.58, 0.32, 0.42, 0.22, 0.42],
    tags: [
      { tag: 'indie folk', category: 'genre', weight: 0.9 },
      { tag: 'nostalgic', category: 'mood', weight: 0.86 },
      { tag: 'harmony', category: 'mood', weight: 0.75 },
    ],
  },
  {
    title: 'Sparks',
    artist: 'Coldplay',
    album: 'Parachutes',
    releaseYear: 2000,
    durationMs: 227000,
    language: 'en',
    tempoBpm: 102,
    energy: 0.28,
    acousticness: 0.88,
    instrumentalness: 0.06,
    danceability: 0.41,
    loudnessDb: -13.2,
    rhythmicRegularity: 0.68,
    musicalComplexity: 0.42,
    vocalIntimacy: 0.9,
    timbreBrightness: 0.4,
    music: [0.92, 0.7, 0.4, 0.08, 0.3],
    valence: 0.44,
    arousal: 0.28,
    gems: [0.54, 0.42, 0.9, 0.83, 0.77, 0.1, 0.2, 0.14, 0.36],
    tags: [
      { tag: 'alternative rock', category: 'genre', weight: 0.78 },
      { tag: 'tender', category: 'mood', weight: 0.9 },
      { tag: 'acoustic guitar', category: 'instrument', weight: 0.85 },
    ],
  },
  {
    title: 'Mystery of Love',
    artist: 'Sufjan Stevens',
    album: 'Call Me by Your Name (OST)',
    releaseYear: 2017,
    durationMs: 248000,
    language: 'en',
    tempoBpm: 106,
    energy: 0.36,
    acousticness: 0.91,
    instrumentalness: 0.04,
    danceability: 0.5,
    loudnessDb: -11.9,
    rhythmicRegularity: 0.66,
    musicalComplexity: 0.68,
    vocalIntimacy: 0.89,
    timbreBrightness: 0.56,
    music: [0.89, 0.68, 0.78, 0.08, 0.24],
    valence: 0.58,
    arousal: 0.38,
    gems: [0.84, 0.66, 0.85, 0.84, 0.81, 0.12, 0.48, 0.12, 0.29],
    tags: [
      { tag: 'indie folk', category: 'genre', weight: 0.92 },
      { tag: 'wonder', category: 'mood', weight: 0.84 },
      { tag: 'peaceful', category: 'mood', weight: 0.82 },
    ],
  },
  {
    title: 'Blue Ridge Mountains',
    artist: 'Fleet Foxes',
    album: 'Fleet Foxes',
    releaseYear: 2008,
    durationMs: 265000,
    language: 'en',
    tempoBpm: 92,
    energy: 0.49,
    acousticness: 0.85,
    instrumentalness: 0.03,
    danceability: 0.44,
    loudnessDb: -9.8,
    rhythmicRegularity: 0.6,
    musicalComplexity: 0.72,
    vocalIntimacy: 0.68,
    timbreBrightness: 0.58,
    music: [0.78, 0.74, 0.72, 0.18, 0.22],
    valence: 0.62,
    arousal: 0.48,
    gems: [0.8, 0.68, 0.72, 0.82, 0.75, 0.24, 0.52, 0.14, 0.24],
    tags: [
      { tag: 'chamber folk', category: 'genre', weight: 0.9 },
      { tag: 'nostalgic', category: 'mood', weight: 0.82 },
      { tag: 'pastoral', category: 'mood', weight: 0.78 },
    ],
  },
  {
    title: 'Bloom (Bonus Track)',
    artist: 'The Paper Kites',
    album: 'Woodland',
    releaseYear: 2011,
    durationMs: 210000,
    language: 'en',
    tempoBpm: 88,
    energy: 0.26,
    acousticness: 0.94,
    instrumentalness: 0.06,
    danceability: 0.46,
    loudnessDb: -13.6,
    rhythmicRegularity: 0.72,
    musicalComplexity: 0.4,
    vocalIntimacy: 0.95,
    timbreBrightness: 0.48,
    music: [0.94, 0.78, 0.42, 0.05, 0.26],
    valence: 0.66,
    arousal: 0.33,
    gems: [0.64, 0.46, 0.92, 0.79, 0.86, 0.08, 0.54, 0.06, 0.16],
    tags: [
      { tag: 'indie folk', category: 'genre', weight: 0.94 },
      { tag: 'tender', category: 'mood', weight: 0.92 },
      { tag: 'peaceful', category: 'mood', weight: 0.86 },
    ],
  },
  {
    title: 'Motion Picture Soundtrack',
    artist: 'Radiohead',
    album: 'Kid A',
    releaseYear: 2000,
    durationMs: 201000,
    language: 'en',
    tempoBpm: 62,
    energy: 0.18,
    acousticness: 0.79,
    instrumentalness: 0.24,
    danceability: 0.22,
    loudnessDb: -15.4,
    rhythmicRegularity: 0.34,
    musicalComplexity: 0.76,
    vocalIntimacy: 0.88,
    timbreBrightness: 0.28,
    music: [0.82, 0.32, 0.84, 0.22, 0.2],
    valence: 0.18,
    arousal: 0.2,
    gems: [0.56, 0.62, 0.52, 0.74, 0.48, 0.14, 0.06, 0.44, 0.86],
    tags: [
      { tag: 'art rock', category: 'genre', weight: 0.92 },
      { tag: 'melancholic', category: 'mood', weight: 0.9 },
      { tag: 'organ', category: 'instrument', weight: 0.8 },
    ],
  },
  {
    title: 'Saman',
    artist: 'Olafur Arnalds',
    album: 're:member',
    releaseYear: 2018,
    durationMs: 132000,
    language: 'zxx',
    tempoBpm: 66,
    energy: 0.16,
    acousticness: 0.96,
    instrumentalness: 0.95,
    danceability: 0.24,
    loudnessDb: -16.8,
    rhythmicRegularity: 0.48,
    musicalComplexity: 0.66,
    vocalIntimacy: 0.05,
    timbreBrightness: 0.42,
    music: [0.95, 0.4, 0.88, 0.06, 0.18],
    valence: 0.48,
    arousal: 0.22,
    gems: [0.78, 0.72, 0.8, 0.74, 0.92, 0.06, 0.2, 0.08, 0.3],
    tags: [
      { tag: 'modern classical', category: 'genre', weight: 0.96 },
      { tag: 'instrumental', category: 'mood', weight: 0.98 },
      { tag: 'piano', category: 'instrument', weight: 0.96 },
    ],
  },
  {
    title: 'Pink Moon',
    artist: 'Nick Drake',
    album: 'Pink Moon',
    releaseYear: 1972,
    durationMs: 123000,
    language: 'en',
    tempoBpm: 94,
    energy: 0.24,
    acousticness: 0.95,
    instrumentalness: 0.1,
    danceability: 0.56,
    loudnessDb: -14.2,
    rhythmicRegularity: 0.76,
    musicalComplexity: 0.56,
    vocalIntimacy: 0.96,
    timbreBrightness: 0.44,
    music: [0.9, 0.82, 0.68, 0.06, 0.12],
    valence: 0.45,
    arousal: 0.29,
    gems: [0.68, 0.54, 0.8, 0.9, 0.78, 0.08, 0.28, 0.14, 0.42],
    tags: [
      { tag: 'folk', category: 'genre', weight: 0.95 },
      { tag: 'intimate', category: 'mood', weight: 0.92 },
      { tag: 'acoustic guitar', category: 'instrument', weight: 0.95 },
    ],
  },
  {
    title: 'Greenback Boogie',
    artist: 'Ima Robot',
    album: 'Another Man’s Treasure',
    releaseYear: 2010,
    durationMs: 208000,
    language: 'en',
    tempoBpm: 126,
    energy: 0.84,
    acousticness: 0.12,
    instrumentalness: 0.02,
    danceability: 0.72,
    loudnessDb: -5.4,
    rhythmicRegularity: 0.84,
    musicalComplexity: 0.48,
    vocalIntimacy: 0.4,
    timbreBrightness: 0.76,
    music: [0.18, 0.44, 0.36, 0.74, 0.78],
    valence: 0.72,
    arousal: 0.84,
    gems: [0.22, 0.18, 0.14, 0.26, 0.12, 0.78, 0.84, 0.42, 0.08],
    tags: [
      { tag: 'indie rock', category: 'genre', weight: 0.9 },
      { tag: 'energetic', category: 'mood', weight: 0.88 },
    ],
  },
];

function buildMusicalVector(t: SeedTrack): number[] {
  const normTempo = Math.max(0, Math.min(1, (t.tempoBpm - 40) / 160));
  const normLoudness = Math.max(0, Math.min(1, (t.loudnessDb + 30) / 30));
  return [
    normTempo,
    t.energy,
    t.acousticness,
    t.instrumentalness,
    t.danceability,
    normLoudness,
    t.rhythmicRegularity,
    t.musicalComplexity,
    t.vocalIntimacy,
    t.timbreBrightness,
    ...t.music,
    t.releaseYear ? Math.max(0, Math.min(1, (t.releaseYear - 1950) / 80)) : 0.5,
  ].map((n) => Number(n.toFixed(4)));
}

function buildEmotionVector(t: SeedTrack): number[] {
  return [t.valence, t.arousal, ...t.gems].map((n) => Number(n.toFixed(4)));
}

async function seed() {
  const db = getDb();

  await db
    .insert(schema.modelVersions)
    .values({
      name: 'seed-preview',
      version: '1.0.0',
      kind: 'human',
      licenseScope: 'commercial_ok',
      notes: 'Curated development seed vectors for Phase 4 pgvector & Phase 5 baseline verification.',
    })
    .onConflictDoNothing();

  const [model] = await db
    .select()
    .from(schema.modelVersions)
    .where(
      and(
        eq(schema.modelVersions.name, 'seed-preview'),
        eq(schema.modelVersions.version, '1.0.0')
      )
    );

  if (!model) {
    throw new Error('Failed to resolve seed-preview model_version.');
  }

  for (const item of SEED_TRACKS) {
    const artistNorm = normalizeText(item.artist);
    let [artist] = await db
      .select()
      .from(schema.artists)
      .where(eq(schema.artists.normalizedName, artistNorm));

    if (!artist) {
      [artist] = await db
        .insert(schema.artists)
        .values({
          name: item.artist,
          normalizedName: artistNorm,
        })
        .returning();
    }

    let [album] = await db
      .select()
      .from(schema.albums)
      .where(and(eq(schema.albums.artistId, artist.id), eq(schema.albums.title, item.album)));

    if (!album) {
      [album] = await db
        .insert(schema.albums)
        .values({
          title: item.album,
          artistId: artist.id,
          releaseYear: item.releaseYear,
        })
        .returning();
    }

    const parsed = parseTrackTitle(item.title);
    let [track] = await db
      .select()
      .from(schema.tracks)
      .where(
        and(
          eq(schema.tracks.artistId, artist.id),
          eq(schema.tracks.normalizedTitle, parsed.normalized),
          eq(schema.tracks.versionTag, parsed.versionTag)
        )
      );

    if (!track) {
      [track] = await db
        .insert(schema.tracks)
        .values({
          title: parsed.canonical,
          normalizedTitle: parsed.normalized,
          versionTag: parsed.versionTag,
          artistId: artist.id,
          albumId: album.id,
          durationMs: item.durationMs,
          releaseYear: item.releaseYear,
          language: item.language,
          isCatalogueActive: true,
          dataLicense: 'dev-seed',
        })
        .returning();
    }

    await db
      .insert(schema.songFeatures)
      .values({
        trackId: track.id,
        modelVersionId: model.id,
        source: 'curated-dev-seed',
        labelStatus: 'human',
        confidence: 0.7,
        tempoBpm: item.tempoBpm,
        energy: item.energy,
        acousticness: item.acousticness,
        instrumentalness: item.instrumentalness,
        danceability: item.danceability,
        loudnessDb: item.loudnessDb,
        rhythmicRegularity: item.rhythmicRegularity,
        musicalComplexity: item.musicalComplexity,
        vocalIntimacy: item.vocalIntimacy,
        timbreBrightness: item.timbreBrightness,
        musicMellow: item.music[0],
        musicUnpretentious: item.music[1],
        musicSophisticated: item.music[2],
        musicIntense: item.music[3],
        musicContemporary: item.music[4],
        valence: item.valence,
        arousal: item.arousal,
        gemsWonder: item.gems[0],
        gemsTranscendence: item.gems[1],
        gemsTenderness: item.gems[2],
        gemsNostalgia: item.gems[3],
        gemsPeacefulness: item.gems[4],
        gemsPower: item.gems[5],
        gemsJoyfulActivation: item.gems[6],
        gemsTension: item.gems[7],
        gemsSadness: item.gems[8],
        emotionVector: buildEmotionVector(item),
        musicalVector: buildMusicalVector(item),
      })
      .onConflictDoNothing();

    for (const t of item.tags) {
      await db
        .insert(schema.songTags)
        .values({
          trackId: track.id,
          tag: t.tag,
          category: t.category,
          weight: t.weight,
          source: 'curated-dev-seed',
          licenseScope: 'commercial_ok',
        })
        .onConflictDoNothing();
    }
  }

  console.log(`Seed complete: ${SEED_TRACKS.length} dev-seed tracks ready in Neon PostgreSQL.`);
}

seed().catch((err) => {
  console.error('Seed failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
