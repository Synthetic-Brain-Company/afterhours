/**
 * Fast batched importer for Layer B (`artists`, `albums`, `tracks`, `song_features`, `song_tags`)
 * and Layer A (`global_recordings`) into Neon PostgreSQL.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { neon } from '@neondatabase/serverless';
import { normalizeText, parseTrackTitle } from '../music/normalize';

interface LayerBRecord {
  mbid: string;
  title: string;
  artist: string;
  artist_mbid?: string | null;
  artist_country?: string | null;
  language?: string | null;
  album?: string | null;
  release_year?: number | null;
  duration_ms?: number | null;
  isrc?: string | null;
  version_tag?: string;
  data_license: string;
  source: string;
  label_status: string;
  confidence: number;
  features: Record<string, number | null>;
  musical_vector: number[];
  emotion_vector: number[];
  tags?: Array<{ tag: string; category: string; weight: number }>;
}

interface LayerARecord {
  mbid: string;
  title: string;
  normalized_title: string;
  artist_mbid?: string | null;
  artist_name: string;
  normalized_artist: string;
  artist_country?: string | null;
  language?: string | null;
  release_year?: number | null;
  duration_ms?: number | null;
  isrc?: string | null;
  tags: string[];
}

function toVec(v: number[]): string {
  return `[${v.map((n) => Number(n).toFixed(4)).join(',')}]`;
}

async function execRetry(
  sql: ReturnType<typeof neon<false, false>>,
  query: string,
  params: unknown[] = []
) {
  try {
    return await sql.query(query, params);
  } catch {
    await new Promise((r) => setTimeout(r, 350));
    return await sql.query(query, params);
  }
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL or DATABASE_URL_UNPOOLED is required.');

  const layerBPath = path.resolve(
    process.cwd(),
    '../../services/music-engine/data/catalogue_acousticbrainz.json'
  );
  const layerAPath = path.resolve(
    process.cwd(),
    '../../services/music-engine/data/layer_a_global.json'
  );

  const bRecords = JSON.parse(readFileSync(layerBPath, 'utf8')) as LayerBRecord[];
  const aRecords = JSON.parse(readFileSync(layerAPath, 'utf8')) as LayerARecord[];

  const sql = neon(databaseUrl);

  const [mv] = (await execRetry(
    sql,
    `INSERT INTO model_versions (name, version, kind, license_scope, notes)
     VALUES ($1, $2, 'audio_features', 'commercial_ok', $3)
     ON CONFLICT (name, version) DO UPDATE SET notes = EXCLUDED.notes
     RETURNING id`,
    [
      'acousticbrainz-ab-v1',
      '1.0.0',
      'Deterministic MUSIC-5, Russell (1980), and GEMS-9 machine projections from CC0 AcousticBrainz + ListenBrainz metadata.',
    ]
  )) as Array<{ id: string }>;
  const modelVersionId = mv.id;

  const existingArtists = (await execRetry(
    sql,
    `SELECT id, normalized_name, musicbrainz_artist_id, country FROM artists`
  )) as Array<{
    id: string;
    normalized_name: string;
    musicbrainz_artist_id: string | null;
    country: string | null;
  }>;
  const artistByNorm = new Map<string, { id: string; country: string | null }>();
  const artistByMbid = new Map<string, string>();
  for (const r of existingArtists) {
    artistByNorm.set(r.normalized_name, { id: r.id, country: r.country });
    if (r.musicbrainz_artist_id) artistByMbid.set(r.musicbrainz_artist_id, r.id);
  }

  const existingTracks = (await execRetry(
    sql,
    `SELECT id, artist_id, normalized_title, version_tag, musicbrainz_recording_id FROM tracks`
  )) as Array<{
    id: string;
    artist_id: string;
    normalized_title: string;
    version_tag: string;
    musicbrainz_recording_id: string | null;
  }>;
  const trackByKey = new Map<string, string>();
  const trackByMbid = new Map<string, string>();
  for (const r of existingTracks) {
    trackByKey.set(`${r.artist_id}::${r.normalized_title}::${r.version_tag}`, r.id);
    if (r.musicbrainz_recording_id) trackByMbid.set(r.musicbrainz_recording_id, r.id);
  }

  const existingAlbums = (await execRetry(
    sql,
    `SELECT id, artist_id, title FROM albums`
  )) as Array<{ id: string; artist_id: string; title: string }>;
  const albumMap = new Map<string, string>();
  for (const r of existingAlbums) albumMap.set(`${r.artist_id}::${r.title}`, r.id);

  let bInserted = 0;
  let bEnriched = 0;

  // Phase 1: Batch-update country, language, year, and ListenBrainz tags for existing tracks via jsonb_to_recordset.
  const existingTrackPatch: Array<{
    artist_id: string;
    artist_country: string | null;
    track_id: string;
    language: string | null;
    release_year: number | null;
    mbid: string | null;
    genre_tags: string[];
  }> = [];
  const toInsert: LayerBRecord[] = [];

  for (const rec of bRecords) {
    const artistNorm = normalizeText(rec.artist);
    if (!artistNorm) continue;
    const artistId =
      (rec.artist_mbid ? artistByMbid.get(rec.artist_mbid) : undefined) ??
      artistByNorm.get(artistNorm)?.id;
    const parsed = parseTrackTitle(rec.title);
    const versionTag = rec.version_tag || parsed.versionTag || 'original';
    const tKey = artistId ? `${artistId}::${parsed.normalized}::${versionTag}` : '';
    const existingTrackId =
      (rec.mbid ? trackByMbid.get(rec.mbid) : undefined) ?? (tKey ? trackByKey.get(tKey) : undefined);

    if (artistId && existingTrackId) {
      if (rec.mbid) trackByMbid.set(rec.mbid, existingTrackId);
      existingTrackPatch.push({
        artist_id: artistId,
        artist_country: rec.artist_country ?? null,
        track_id: existingTrackId,
        language: rec.language ?? null,
        release_year: rec.release_year ?? null,
        mbid: rec.mbid ?? null,
        genre_tags: (rec.tags ?? []).filter((t) => t.category === 'genre').map((t) => t.tag),
      });
    } else {
      toInsert.push(rec);
    }
  }

  for (let start = 0; start < existingTrackPatch.length; start += 60) {
    const chunk = existingTrackPatch.slice(start, start + 60);
    await execRetry(
      sql,
      `UPDATE artists a
       SET country = COALESCE(x.artist_country, a.country)
       FROM jsonb_to_recordset($1::jsonb) AS x(artist_id uuid, artist_country text)
       WHERE a.id = x.artist_id AND x.artist_country IS NOT NULL AND a.country IS NULL`,
      [JSON.stringify(chunk)]
    );
    await execRetry(
      sql,
      `UPDATE tracks t
       SET language = COALESCE(x.language, t.language),
           release_year = COALESCE(t.release_year, x.release_year)
       FROM jsonb_to_recordset($1::jsonb) AS x(track_id uuid, language text, release_year smallint)
       WHERE t.id = x.track_id`,
      [JSON.stringify(chunk)]
    );
    const flatTags = chunk.flatMap((c) =>
      c.genre_tags.map((tag) => ({ track_id: c.track_id, tag }))
    );
    if (flatTags.length > 0) {
      await execRetry(
        sql,
        `INSERT INTO song_tags (track_id, tag, category, weight, source, license_scope)
         SELECT x.track_id, x.tag, 'genre', 0.78, 'listenbrainz', 'commercial_ok'
         FROM jsonb_to_recordset($1::jsonb) AS x(track_id uuid, tag text)
         ON CONFLICT DO NOTHING`,
        [JSON.stringify(flatTags)]
      );
    }
    bEnriched += chunk.length;
  }
  console.log(`Batched existing track enrichment: ${bEnriched} tracks updated.`);

  for (let i = 0; i < toInsert.length; i++) {
    const rec = toInsert[i];
    const artistNorm = normalizeText(rec.artist);
    if (!artistNorm) continue;

    let artistId =
      (rec.artist_mbid ? artistByMbid.get(rec.artist_mbid) : undefined) ??
      artistByNorm.get(artistNorm)?.id;

    if (!artistId) {
      const rows = (await execRetry(
        sql,
        `INSERT INTO artists (name, normalized_name, musicbrainz_artist_id, country)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (musicbrainz_artist_id) DO UPDATE
           SET name = EXCLUDED.name, country = COALESCE(EXCLUDED.country, artists.country)
         RETURNING id`,
        [rec.artist.trim(), artistNorm, rec.artist_mbid ?? null, rec.artist_country ?? null]
      )) as Array<{ id: string }>;
      artistId = rows[0].id;
      artistByNorm.set(artistNorm, { id: artistId, country: rec.artist_country ?? null });
      if (rec.artist_mbid) artistByMbid.set(rec.artist_mbid, artistId);
    }

    const parsed = parseTrackTitle(rec.title);
    const versionTag = rec.version_tag || parsed.versionTag || 'original';
    const tKey = `${artistId}::${parsed.normalized}::${versionTag}`;
    if (trackByKey.has(tKey) || (rec.mbid && trackByMbid.has(rec.mbid))) {
      continue;
    }

    let albumId: string | null = null;
    if (rec.album?.trim()) {
      const aTitle = rec.album.trim();
      const aKey = `${artistId}::${aTitle}`;
      albumId = albumMap.get(aKey) ?? null;
      if (!albumId) {
        const rows = (await execRetry(
          sql,
          `INSERT INTO albums (title, artist_id, release_year) VALUES ($1, $2, $3) RETURNING id`,
          [aTitle, artistId, rec.release_year ?? null]
        )) as Array<{ id: string }>;
        albumId = rows[0].id;
        albumMap.set(aKey, albumId);
      }
    }

    const tRows = (await execRetry(
      sql,
      `INSERT INTO tracks (
         title, normalized_title, version_tag, artist_id, album_id,
         isrc, musicbrainz_recording_id, duration_ms, release_year,
         language, is_catalogue_active, data_license
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true, $11)
       ON CONFLICT (musicbrainz_recording_id) DO UPDATE SET language = COALESCE(EXCLUDED.language, tracks.language)
       RETURNING id`,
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
        rec.language ?? null,
        rec.data_license,
      ]
    )) as Array<{ id: string }>;
    const trackId = tRows[0].id;
    trackByKey.set(tKey, trackId);
    if (rec.mbid) trackByMbid.set(rec.mbid, trackId);

    const f = rec.features;
    await execRetry(
      sql,
      `INSERT INTO song_features (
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
       ON CONFLICT (track_id, model_version_id) DO NOTHING`,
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

    for (const tg of rec.tags ?? []) {
      await execRetry(
        sql,
        `INSERT INTO song_tags (track_id, tag, category, weight, source, license_scope)
         VALUES ($1, $2, $3, $4, 'acousticbrainz', 'commercial_ok')
         ON CONFLICT DO NOTHING`,
        [trackId, tg.tag, tg.category, tg.weight]
      );
    }

    bInserted++;
    if (bInserted % 50 === 0) console.log(`Layer B inserted=${bInserted}...`);
  }

  // Upsert Layer A (`global_recordings`) in batches of 40 via jsonb_to_recordset!
  let aUpserted = 0;
  for (let start = 0; start < aRecords.length; start += 40) {
    const chunk = aRecords.slice(start, start + 40).map((r) => ({
      mbid: r.mbid,
      title: r.title,
      normalized_title: r.normalized_title,
      artist_mbid: r.artist_mbid ?? null,
      artist_name: r.artist_name,
      normalized_artist: r.normalized_artist,
      artist_country: r.artist_country ?? null,
      language: r.language ?? null,
      release_year: r.release_year ?? null,
      duration_ms: r.duration_ms ?? null,
      isrc: r.isrc ?? null,
      tags: r.tags ?? [],
      layer_b_track_id: trackByMbid.get(r.mbid) ?? null,
    }));

    await execRetry(
      sql,
      `INSERT INTO global_recordings (
         mbid, title, normalized_title, artist_mbid, artist_name, normalized_artist,
         artist_country, language, release_year, duration_ms, isrc, tags, layer_b_track_id
       )
       SELECT
         x.mbid, x.title, x.normalized_title, x.artist_mbid, x.artist_name, x.normalized_artist,
         x.artist_country, x.language, x.release_year, x.duration_ms, x.isrc, x.tags, x.layer_b_track_id
       FROM jsonb_to_recordset($1::jsonb) AS x(
         mbid uuid, title text, normalized_title text, artist_mbid uuid, artist_name text, normalized_artist text,
         artist_country text, language text, release_year smallint, duration_ms integer, isrc text,
         tags text[], layer_b_track_id uuid
       )
       ON CONFLICT (mbid) DO UPDATE SET
         artist_country = COALESCE(EXCLUDED.artist_country, global_recordings.artist_country),
         language = COALESCE(EXCLUDED.language, global_recordings.language),
         release_year = COALESCE(EXCLUDED.release_year, global_recordings.release_year),
         tags = CASE WHEN array_length(EXCLUDED.tags, 1) > 0 THEN EXCLUDED.tags ELSE global_recordings.tags END,
         layer_b_track_id = COALESCE(EXCLUDED.layer_b_track_id, global_recordings.layer_b_track_id),
         updated_at = now()`,
      [JSON.stringify(chunk)]
    );
    aUpserted += chunk.length;
  }

  console.log(`Two-layer sync complete: Layer B inserted=${bInserted}, enriched=${bEnriched}; Layer A upserted=${aUpserted}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
