import { neon } from '@neondatabase/serverless';
import { GEMS_DIMENSIONS } from '@afterhours/shared';
import type { CandidateTrack } from './vectors';

function parsePgVector(raw: unknown): number[] {
  if (Array.isArray(raw)) return raw.map((v) => Number(v));
  if (typeof raw === 'string') {
    const trimmed = raw.trim().replace(/^\[|\]$/g, '');
    if (!trimmed) return [];
    return trimmed.split(',').map((v) => Number(v));
  }
  return [];
}

function toVectorLiteral(vec: number[]): string {
  return `[${vec.map((n) => Number(n).toFixed(4)).join(',')}]`;
}

const TRACK_SELECT_COLUMNS = `
  t.id,
  t.title,
  t.normalized_title,
  t.version_tag,
  t.artist_id,
  a.name AS artist_name,
  COALESCE(al.title, '') AS album_title,
  t.release_year,
  t.duration_ms,
  t.isrc,
  t.spotify_track_id,
  t.spotify_url,
  t.data_license,
  sf.source,
  sf.label_status,
  sf.confidence,
  sf.tempo_bpm,
  sf.energy,
  sf.acousticness,
  sf.instrumentalness,
  sf.danceability,
  sf.loudness_db,
  sf.rhythmic_regularity,
  sf.musical_complexity,
  sf.vocal_intimacy,
  sf.timbre_brightness,
  sf.music_mellow,
  sf.music_unpretentious,
  sf.music_sophisticated,
  sf.music_intense,
  sf.music_contemporary,
  sf.valence,
  sf.arousal,
  sf.gems_wonder,
  sf.gems_transcendence,
  sf.gems_tenderness,
  sf.gems_nostalgia,
  sf.gems_peacefulness,
  sf.gems_power,
  sf.gems_joyful_activation,
  sf.gems_tension,
  sf.gems_sadness,
  sf.emotion_vector::text AS emotion_vector_text,
  sf.musical_vector::text AS musical_vector_text,
  sf.lyrical_vector::text AS lyrical_vector_text
`;

function mapTrackRow(
  r: Record<string, unknown>,
  tagsByTrack: Map<string, Array<{ tag: string; category: string; weight: number }>>
): CandidateTrack {
  const id = String(r.id);
  const gems = {} as Record<(typeof GEMS_DIMENSIONS)[number], number>;
  for (const dim of GEMS_DIMENSIONS) {
    gems[dim] = Number(r[`gems_${dim}`] ?? 0);
  }
  const lyricalParsed = r.lyrical_vector_text ? parsePgVector(r.lyrical_vector_text) : [];

  return {
    id,
    title: String(r.title),
    normalizedTitle: String(r.normalized_title),
    versionTag: String(r.version_tag ?? 'original'),
    artistId: String(r.artist_id),
    artist: String(r.artist_name),
    album: String(r.album_title ?? ''),
    releaseYear: r.release_year !== null ? Number(r.release_year) : null,
    durationMs: r.duration_ms !== null ? Number(r.duration_ms) : null,
    isrc: r.isrc ? String(r.isrc) : null,
    spotifyTrackId: r.spotify_track_id ? String(r.spotify_track_id) : null,
    spotifyUrl: r.spotify_url ? String(r.spotify_url) : null,
    dataLicense: String(r.data_license ?? 'unknown'),
    source: String(r.source ?? 'unknown'),
    labelStatus: String(r.label_status ?? 'machine'),
    confidence: Number(r.confidence ?? 0.5),
    tempoBpm: Number(r.tempo_bpm ?? 80),
    energy: Number(r.energy ?? 0.4),
    acousticness: Number(r.acousticness ?? 0.5),
    instrumentalness: Number(r.instrumentalness ?? 0.1),
    danceability: Number(r.danceability ?? 0.4),
    loudnessDb: Number(r.loudness_db ?? -12),
    rhythmicRegularity: Number(r.rhythmic_regularity ?? 0.5),
    musicalComplexity: Number(r.musical_complexity ?? 0.5),
    vocalIntimacy: Number(r.vocal_intimacy ?? 0.5),
    timbreBrightness: Number(r.timbre_brightness ?? 0.5),
    musicMellow: Number(r.music_mellow ?? 0.5),
    musicUnpretentious: Number(r.music_unpretentious ?? 0.5),
    musicSophisticated: Number(r.music_sophisticated ?? 0.5),
    musicIntense: Number(r.music_intense ?? 0.5),
    musicContemporary: Number(r.music_contemporary ?? 0.5),
    valence: Number(r.valence ?? 0.5),
    arousal: Number(r.arousal ?? 0.4),
    gems,
    emotionVector: parsePgVector(r.emotion_vector_text),
    musicalVector: parsePgVector(r.musical_vector_text),
    lyricalVector: lyricalParsed.length > 0 ? lyricalParsed : null,
    tags: tagsByTrack.get(id) ?? [],
  };
}

async function fetchTagsForTracks(
  sql: ReturnType<typeof neon<false, false>>,
  trackIds: string[]
): Promise<Map<string, Array<{ tag: string; category: string; weight: number }>>> {
  const tagsByTrack = new Map<string, Array<{ tag: string; category: string; weight: number }>>();
  if (trackIds.length === 0) return tagsByTrack;
  const tagRows = (await sql.query(
    `SELECT track_id, tag, category, weight FROM song_tags WHERE track_id = ANY($1::uuid[])`,
    [trackIds]
  )) as Array<Record<string, unknown>>;

  for (const tr of tagRows) {
    const tid = String(tr.track_id);
    const list = tagsByTrack.get(tid) ?? [];
    list.push({
      tag: String(tr.tag),
      category: String(tr.category),
      weight: Number(tr.weight ?? 0.5),
    });
    tagsByTrack.set(tid, list);
  }
  return tagsByTrack;
}

export async function retrieveCandidatesFromNeon(opts: {
  databaseUrl: string;
  emotionVector: number[];
  musicalVector: number[];
  limit?: number;
  maxSadness?: number | null;
  maxTempoBpm?: number | null;
}): Promise<CandidateTrack[]> {
  const sql = neon(opts.databaseUrl);
  const limit = Math.min(Math.max(opts.limit ?? 120, 1), 250);
  const emoLit = toVectorLiteral(opts.emotionVector);
  const musLit = toVectorLiteral(opts.musicalVector);

  const conditions: string[] = [
    't.is_catalogue_active = true',
    'sf.emotion_vector IS NOT NULL',
    'sf.musical_vector IS NOT NULL',
  ];
  const params: unknown[] = [emoLit, musLit];

  if (typeof opts.maxSadness === 'number') {
    params.push(opts.maxSadness);
    conditions.push(`sf.gems_sadness <= $${params.length}`);
  }
  if (typeof opts.maxTempoBpm === 'number') {
    params.push(opts.maxTempoBpm);
    conditions.push(`sf.tempo_bpm <= $${params.length}`);
  }
  params.push(limit);

  // Use Euclidean L2 distance (<->) for initial retrieval before weighted calibrated re-ranking.
  const query = `
    SELECT ${TRACK_SELECT_COLUMNS}
    FROM song_features sf
    JOIN tracks t ON t.id = sf.track_id
    JOIN artists a ON a.id = t.artist_id
    LEFT JOIN albums al ON al.id = t.album_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY (
      0.52 * (sf.emotion_vector <-> $1::vector)
      + 0.48 * (sf.musical_vector <-> $2::vector)
    ) ASC
    LIMIT $${params.length}
  `;

  const rows = (await sql.query(query, params)) as Array<Record<string, unknown>>;
  if (rows.length === 0) return [];

  const tagsByTrack = await fetchTagsForTracks(
    sql,
    rows.map((r) => String(r.id))
  );
  return rows.map((r) => mapTrackRow(r, tagsByTrack));
}

/**
 * Fetches a single track directly by its primary key ID (never depends on pgvector ranking position).
 */
export async function fetchTrackByIdFromNeon(opts: {
  databaseUrl: string;
  trackId: string;
}): Promise<CandidateTrack | null> {
  const sql = neon(opts.databaseUrl);
  const rows = (await sql.query(
    `
    SELECT ${TRACK_SELECT_COLUMNS}
    FROM tracks t
    JOIN song_features sf ON sf.track_id = t.id
    JOIN artists a ON a.id = t.artist_id
    LEFT JOIN albums al ON al.id = t.album_id
    WHERE t.id = $1::uuid AND t.is_catalogue_active = true
    LIMIT 1
    `,
    [opts.trackId]
  )) as Array<Record<string, unknown>>;
  if (rows.length === 0) return null;

  const id = String(rows[0].id);
  const tagsByTrack = await fetchTagsForTracks(sql, [id]);
  return mapTrackRow(rows[0], tagsByTrack);
}

export async function findReferenceTrackInNeon(opts: {
  databaseUrl: string;
  normalizedTitle?: string | null;
  artistHint?: string | null;
  promptText?: string;
}): Promise<CandidateTrack | null> {
  const sql = neon(opts.databaseUrl);
  let targetTitle = opts.normalizedTitle?.trim().toLowerCase() || '';

  if (!targetTitle && opts.promptText) {
    const lower = opts.promptText.toLowerCase();
    const rows = (await sql.query(
      `SELECT normalized_title FROM tracks WHERE is_catalogue_active = true`
    )) as Array<{ normalized_title: string }>;
    const matched = rows.find((r) => r.normalized_title.length >= 3 && lower.includes(r.normalized_title));
    if (matched) targetTitle = matched.normalized_title;
  }

  if (!targetTitle) return null;

  let refRows: Array<{ id: string }>;
  if (opts.artistHint?.trim()) {
    refRows = (await sql.query(
      `
      SELECT t.id
      FROM tracks t
      JOIN artists a ON a.id = t.artist_id
      WHERE t.normalized_title = $1
        AND t.is_catalogue_active = true
      ORDER BY (CASE WHEN LOWER(a.name) LIKE '%' || LOWER($2) || '%' THEN 0 ELSE 1 END) ASC
      LIMIT 1
      `,
      [targetTitle, opts.artistHint.trim()]
    )) as Array<{ id: string }>;
  } else {
    refRows = (await sql.query(
      `SELECT t.id FROM tracks t WHERE t.normalized_title = $1 AND t.is_catalogue_active = true LIMIT 1`,
      [targetTitle]
    )) as Array<{ id: string }>;
  }

  if (refRows.length === 0) return null;

  // Fetch directly by DB ID — never depends on pgvector search rank.
  return fetchTrackByIdFromNeon({
    databaseUrl: opts.databaseUrl,
    trackId: String(refRows[0].id),
  });
}

/**
 * Records strictly non-identifying operational telemetry only.
 * Never stores visitor prose, IP address, session ID, or cookies.
 */
export async function recordRecommendationRun(opts: {
  databaseUrl: string;
  aiProvider: string | null;
  aiModel: string | null;
  fallbackTriggered: boolean;
  algorithmVersion: string;
  moodRegulationMode: string;
  referenceResolved: boolean;
  candidateCount: number;
  resultCount: number;
  playlistStatus: 'created' | 'fallback_links' | 'disabled' | 'error';
  latencyMs: number;
}): Promise<void> {
  const sql = neon(opts.databaseUrl);
  await sql.query(
    `
    INSERT INTO recommendation_runs (
      ai_provider, ai_model, fallback_triggered, algorithm_version,
      mood_regulation_mode, reference_resolved, candidate_count,
      result_count, playlist_status, latency_ms
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    `,
    [
      opts.aiProvider,
      opts.aiModel,
      opts.fallbackTriggered,
      opts.algorithmVersion,
      opts.moodRegulationMode,
      opts.referenceResolved,
      opts.candidateCount,
      opts.resultCount,
      opts.playlistStatus,
      opts.latencyMs,
    ]
  );
}
