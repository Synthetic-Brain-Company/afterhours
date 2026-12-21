import { readFileSync } from 'node:fs';
import path from 'node:path';
import { neon } from '@neondatabase/serverless';
import { normalizeText, parseTrackTitle } from '../music/normalize';

interface CatalogueRecord {
  mbid: string;
  title: string;
  artist: string;
  artist_mbid?: string | null;
  album?: string | null;
  release_year?: number | null;
  duration_ms?: number | null;
  isrc?: string | null;
  version_tag?: string;
  data_license: string;
  source: string;
  label_status: string;
  confidence: number;
  model_name: string;
  model_version: string;
  license_scope: string;
  features: Record<string, number | null>;
  musical_vector: number[];
  emotion_vector: number[];
  tags?: Array<{ tag: string; category: string; weight: number }>;
}

function toVec(v: number[]): string {
  return `[${v.map((n) => Number(n).toFixed(4)).join(',')}]`;
}

async function main() {
  const args = process.argv.slice(2);
  const syncMode = args.includes('--sync');
  const inputArg =
    args.find((a) => !a.startsWith('--')) ||
    '../../services/music-engine/data/catalogue_acousticbrainz.json';
  const inputPath = path.resolve(process.cwd(), inputArg);
  const databaseUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL or DATABASE_URL_UNPOOLED is required.');
  }

  const records = JSON.parse(readFileSync(inputPath, 'utf8')) as CatalogueRecord[];
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error(`No records found in ${inputPath}`);
  }

  const sql = neon(databaseUrl);

  const [mv] = (await sql.query(
    `
    INSERT INTO model_versions (name, version, kind, license_scope, notes)
    VALUES ($1, $2, 'audio_features', 'commercial_ok', $3)
    ON CONFLICT (name, version) DO UPDATE SET notes = EXCLUDED.notes
    RETURNING id
    `,
    [
      'acousticbrainz-ab-v1',
      '1.0.0',
      'Deterministic MUSIC-5, Russell (1980), and GEMS-9 machine projections from CC0 AcousticBrainz Essentia high/low-level classifiers. Not human ground truth.',
    ]
  )) as Array<{ id: string }>;

  const modelVersionId = mv.id;

  // Preload existing artists & tracks to stay fast and idempotent without duplicating dev-seed rows.
  const existingArtists = (await sql.query(
    `SELECT id, normalized_name, musicbrainz_artist_id FROM artists`
  )) as Array<{ id: string; normalized_name: string; musicbrainz_artist_id: string | null }>;
  const artistMap = new Map<string, string>();
  const artistMbidMap = new Map<string, string>();
  for (const row of existingArtists) {
    artistMap.set(row.normalized_name, row.id);
    if (row.musicbrainz_artist_id) artistMbidMap.set(row.musicbrainz_artist_id, row.id);
  }

  const existingTracks = (await sql.query(
    `SELECT id, artist_id, normalized_title, version_tag FROM tracks`
  )) as Array<{ id: string; artist_id: string; normalized_title: string; version_tag: string }>;
  const trackMap = new Map<string, string>();
  for (const row of existingTracks) {
    trackMap.set(`${row.artist_id}::${row.normalized_title}::${row.version_tag}`, row.id);
  }

  const existingAlbums = (await sql.query(
    `SELECT id, artist_id, title FROM albums`
  )) as Array<{ id: string; artist_id: string; title: string }>;
  const albumMap = new Map<string, string>();
  for (const row of existingAlbums) albumMap.set(`${row.artist_id}::${row.title}`, row.id);

  let inserted = 0;
  let updated = 0;
  let skippedExisting = 0;
  let failed = 0;

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    try {
      const artistNorm = normalizeText(rec.artist);
      if (!artistNorm) continue;

      let artistId =
        (rec.artist_mbid ? artistMbidMap.get(rec.artist_mbid) : undefined) ??
        artistMap.get(artistNorm);
      if (!artistId) {
        const rows = (await sql.query(
          `INSERT INTO artists (name, normalized_name, musicbrainz_artist_id) VALUES ($1, $2, $3)
           ON CONFLICT (musicbrainz_artist_id) DO UPDATE SET name = EXCLUDED.name
           RETURNING id`,
          [rec.artist.trim(), artistNorm, rec.artist_mbid ?? null]
        )) as Array<{ id: string }>;
        artistId = rows[0].id;
        artistMap.set(artistNorm, artistId);
        if (rec.artist_mbid) artistMbidMap.set(rec.artist_mbid, artistId);
      }

      const parsed = parseTrackTitle(rec.title);
      const versionTag = rec.version_tag || parsed.versionTag || 'original';
      const tKey = `${artistId}::${parsed.normalized}::${versionTag}`;
      const existingTrackId = trackMap.get(tKey);
      if (existingTrackId) {
        if (syncMode && rec.features?.tempo_bpm && rec.musical_vector?.length) {
          await sql.query(
            `UPDATE song_features
             SET tempo_bpm = $2, musical_vector = $3::vector
             WHERE track_id = $1::uuid AND source = 'acousticbrainz' AND ABS(tempo_bpm - $2) > 5`,
            [existingTrackId, rec.features.tempo_bpm, toVec(rec.musical_vector)]
          );
          await sql.query(
            `DELETE FROM song_tags WHERE track_id = $1::uuid AND source = 'acousticbrainz'`,
            [existingTrackId]
          );
          for (const tag of rec.tags ?? []) {
            await sql.query(
              `INSERT INTO song_tags (track_id, tag, category, weight, source, license_scope)
               VALUES ($1::uuid, $2, $3, $4, 'acousticbrainz', 'commercial_ok')
               ON CONFLICT DO NOTHING`,
              [existingTrackId, tag.tag, tag.category, tag.weight]
            );
          }
          updated++;
        } else {
          skippedExisting++;
        }
        continue;
      }

      let albumId: string | null = null;
      if (rec.album?.trim()) {
        const aTitle = rec.album.trim();
        const aKey = `${artistId}::${aTitle}`;
        albumId = albumMap.get(aKey) ?? null;
        if (!albumId) {
          const rows = (await sql.query(
            `INSERT INTO albums (title, artist_id, release_year) VALUES ($1, $2, $3) RETURNING id`,
            [aTitle, artistId, rec.release_year ?? null]
          )) as Array<{ id: string }>;
          albumId = rows[0].id;
          albumMap.set(aKey, albumId);
        }
      }

      const trackRows = (await sql.query(
        `
        INSERT INTO tracks (
          title, normalized_title, version_tag, artist_id, album_id,
          isrc, musicbrainz_recording_id, duration_ms, release_year,
          is_catalogue_active, data_license
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true, $10)
        RETURNING id
        `,
        [
          rec.title.trim(),
          parsed.normalized,
          versionTag,
          artistId,
          albumId,
          rec.isrc ?? null,
          rec.mbid ?? null,
          rec.duration_ms ?? null,
          rec.release_year ?? null,
          rec.data_license,
        ]
      )) as Array<{ id: string }>;
      const trackId = trackRows[0].id;
      trackMap.set(tKey, trackId);

      const f = rec.features;
      await sql.query(
        `
        INSERT INTO song_features (
          track_id, model_version_id, source, label_status, confidence,
          tempo_bpm, energy, acousticness, instrumentalness, danceability,
          loudness_db, rhythmic_regularity, musical_complexity, vocal_intimacy,
          timbre_brightness, music_mellow, music_unpretentious, music_sophisticated,
          music_intense, music_contemporary, valence, arousal,
          gems_wonder, gems_transcendence, gems_tenderness, gems_nostalgia,
          gems_peacefulness, gems_power, gems_joyful_activation, gems_tension, gems_sadness,
          musical_vector, emotion_vector
        )
        VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8, $9, $10,
          $11, $12, $13, $14,
          $15, $16, $17, $18,
          $19, $20, $21, $22,
          $23, $24, $25, $26,
          $27, $28, $29, $30, $31,
          $32::vector, $33::vector
        )
        ON CONFLICT (track_id, model_version_id) DO NOTHING
        `,
        [
          trackId,
          modelVersionId,
          rec.source,
          rec.label_status,
          rec.confidence,
          f.tempo_bpm,
          f.energy,
          f.acousticness,
          f.instrumentalness,
          f.danceability,
          f.loudness_db,
          f.rhythmic_regularity,
          f.musical_complexity,
          f.vocal_intimacy,
          f.timbre_brightness,
          f.music_mellow,
          f.music_unpretentious,
          f.music_sophisticated,
          f.music_intense,
          f.music_contemporary,
          f.valence,
          f.arousal,
          f.gems_wonder,
          f.gems_transcendence,
          f.gems_tenderness,
          f.gems_nostalgia,
          f.gems_peacefulness,
          f.gems_power,
          f.gems_joyful_activation,
          f.gems_tension,
          f.gems_sadness,
          toVec(rec.musical_vector),
          toVec(rec.emotion_vector),
        ]
      );

      for (const tag of rec.tags ?? []) {
        await sql.query(
          `
          INSERT INTO song_tags (track_id, tag, category, weight, source, license_scope)
          VALUES ($1, $2, $3, $4, 'acousticbrainz', 'commercial_ok')
          ON CONFLICT DO NOTHING
          `,
          [trackId, tag.tag, tag.category, tag.weight]
        );
      }

      inserted++;
      if (inserted % 50 === 0) {
        console.log(`Imported ${inserted} tracks...`);
      }
    } catch (err) {
      failed++;
      if (failed <= 5) {
        console.warn(`Failed record ${rec.title} — ${rec.artist}:`, err instanceof Error ? err.message : err);
      }
    }
  }

  console.log(
    `Import done: inserted=${inserted}, updated=${updated}, skippedExisting=${skippedExisting}, failed=${failed}`
  );
}

main().catch((err) => {
  console.error('Import failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
