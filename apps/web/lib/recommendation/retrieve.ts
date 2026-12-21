import { neon } from '@neondatabase/serverless';
import { GEMS_DIMENSIONS } from '@afterhours/shared';
import { normalizeText, tokenSimilarity } from '@/lib/music/normalize';
import { buildExternalMetadataCandidateTrack } from './external-ref';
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
  t.musicbrainz_recording_id,
  t.language,
  a.country AS artist_country,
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
    musicbrainzRecordingId: r.musicbrainz_recording_id ? String(r.musicbrainz_recording_id) : null,
    language: r.language ? String(r.language) : null,
    artistCountry: r.artist_country ? String(r.artist_country) : null,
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

export interface RetrievalChannelMeta {
  retrievalChannel: 'vector_knn' | 'facet_match' | 'layer_a_cf' | 'reference_direct';
  retrievalRank: number;
}

export interface RetrievalWithTraceResult {
  candidates: CandidateTrack[];
  channelById: Map<string, RetrievalChannelMeta>;
  channelCounts: {
    vector_knn: number;
    facet_match: number;
    layer_a_cf: number;
    total_unique: number;
  };
  retrievalStrategy: string;
}

export async function retrieveCandidatesWithTraceFromNeon(opts: {
  databaseUrl: string;
  emotionVector: number[];
  musicalVector: number[];
  genrePreferences?: string[];
  languagePreferences?: string[];
  countryPreferences?: string[];
  eraDecade?: number | null;
  referenceMbid?: string | null;
  limit?: number;
  maxSadness?: number | null;
  maxTempoBpm?: number | null;
}): Promise<RetrievalWithTraceResult> {
  const sql = neon(opts.databaseUrl);
  const limit = Math.min(Math.max(opts.limit ?? 120, 1), 250);
  const emoLit = toVectorLiteral(opts.emotionVector);
  const musLit = toVectorLiteral(opts.musicalVector);

  const baseConds: string[] = [
    't.is_catalogue_active = true',
    'sf.emotion_vector IS NOT NULL',
    'sf.musical_vector IS NOT NULL',
  ];
  const baseParams: unknown[] = [emoLit, musLit];

  if (typeof opts.maxSadness === 'number') {
    baseParams.push(opts.maxSadness);
    baseConds.push(`sf.gems_sadness <= $${baseParams.length}`);
  }
  if (typeof opts.maxTempoBpm === 'number') {
    baseParams.push(opts.maxTempoBpm);
    baseConds.push(`sf.tempo_bpm <= $${baseParams.length}`);
  }

  // Channel 1: HNSW L2 Vector KNN across emotional & musical embeddings.
  const vecParams = [...baseParams, limit];
  const vecQuery = `
    SELECT ${TRACK_SELECT_COLUMNS}
    FROM song_features sf
    JOIN tracks t ON t.id = sf.track_id
    JOIN artists a ON a.id = t.artist_id
    LEFT JOIN albums al ON al.id = t.album_id
    WHERE ${baseConds.join(' AND ')}
    ORDER BY (
      0.52 * (sf.emotion_vector <-> $1::vector)
      + 0.48 * (sf.musical_vector <-> $2::vector)
    ) ASC
    LIMIT $${vecParams.length}
  `;

  type TaggedQuery = { channel: 'vector_knn' | 'facet_match' | 'layer_a_cf'; promise: Promise<Array<Record<string, unknown>>> };
  const queries: TaggedQuery[] = [
    {
      channel: 'vector_knn',
      promise: sql.query(vecQuery, vecParams) as Promise<Array<Record<string, unknown>>>,
    },
  ];

  // Channel 2: Metadata / Genre / Language / Country / Era Facet Retrieval.
  const genres = (opts.genrePreferences ?? []).map((g) => g.toLowerCase()).filter(Boolean);
  const langs = (opts.languagePreferences ?? []).map((l) => l.toLowerCase()).filter(Boolean);
  const countries = (opts.countryPreferences ?? []).map((c) => c.toUpperCase()).filter(Boolean);
  const hasFacets =
    genres.length > 0 || langs.length > 0 || countries.length > 0 || typeof opts.eraDecade === 'number';

  if (hasFacets) {
    const facetParams = [...baseParams];
    const facetOrs: string[] = [];
    if (genres.length > 0) {
      facetParams.push(genres);
      facetOrs.push(
        `EXISTS (SELECT 1 FROM song_tags st WHERE st.track_id = t.id AND LOWER(st.tag) = ANY($${facetParams.length}::text[]))`
      );
    }
    if (langs.length > 0) {
      facetParams.push(langs);
      facetOrs.push(`LOWER(t.language) = ANY($${facetParams.length}::text[])`);
    }
    if (countries.length > 0) {
      facetParams.push(countries);
      facetOrs.push(`UPPER(a.country) = ANY($${facetParams.length}::text[])`);
    }
    if (typeof opts.eraDecade === 'number') {
      facetParams.push(opts.eraDecade - 2, opts.eraDecade + 11);
      facetOrs.push(`t.release_year BETWEEN $${facetParams.length - 1} AND $${facetParams.length}`);
    }
    facetParams.push(90);
    const facetQuery = `
      SELECT ${TRACK_SELECT_COLUMNS}
      FROM song_features sf
      JOIN tracks t ON t.id = sf.track_id
      JOIN artists a ON a.id = t.artist_id
      LEFT JOIN albums al ON al.id = t.album_id
      WHERE ${baseConds.join(' AND ')}
        AND (${facetOrs.join(' OR ')})
      ORDER BY (
        0.52 * (sf.emotion_vector <-> $1::vector)
        + 0.48 * (sf.musical_vector <-> $2::vector)
      ) ASC
      LIMIT $${facetParams.length}
    `;
    queries.push({
      channel: 'facet_match',
      promise: sql.query(facetQuery, facetParams) as Promise<Array<Record<string, unknown>>>,
    });
  }

  // Channel 3: Layer A ListenBrainz similarity graph -> Layer B tracks.
  if (opts.referenceMbid) {
    const cfParams = [...baseParams, opts.referenceMbid];
    const cfQuery = `
      SELECT ${TRACK_SELECT_COLUMNS}
      FROM global_similar_recordings gsr
      JOIN global_recordings gr ON gr.mbid = gsr.target_mbid
      JOIN tracks t ON t.id = gr.layer_b_track_id
      JOIN song_features sf ON sf.track_id = t.id
      JOIN artists a ON a.id = t.artist_id
      LEFT JOIN albums al ON al.id = t.album_id
      WHERE gsr.source_mbid = $${cfParams.length}::uuid
        AND ${baseConds.join(' AND ')}
      ORDER BY gsr.similarity DESC
      LIMIT 40
    `;
    queries.push({
      channel: 'layer_a_cf',
      promise: (sql.query(cfQuery, cfParams) as Promise<Array<Record<string, unknown>>>).catch(() => []),
    });
  }

  const results = await Promise.all(queries.map((q) => q.promise));
  const byId = new Map<string, Record<string, unknown>>();
  const channelById = new Map<string, RetrievalChannelMeta>();
  const channelCounts = {
    vector_knn: 0,
    facet_match: 0,
    layer_a_cf: 0,
    total_unique: 0,
  };

  for (let qIdx = 0; qIdx < queries.length; qIdx++) {
    const ch = queries[qIdx].channel;
    const list = results[qIdx];
    channelCounts[ch] = list.length;
    for (let rIdx = 0; rIdx < list.length; rIdx++) {
      const row = list[rIdx];
      const id = String(row.id);
      if (!byId.has(id)) {
        byId.set(id, row);
        channelById.set(id, { retrievalChannel: ch, retrievalRank: rIdx + 1 });
      }
    }
  }
  channelCounts.total_unique = byId.size;

  // Non-blocking background queue: record popular un-enriched Layer A matches for future expansion (zero PII).
  if (hasFacets) {
    void queueMissingLayerAGaps(sql, { genres, langs, countries, eraDecade: opts.eraDecade ?? null }).catch(
      () => undefined
    );
  }

  const mergedRows = [...byId.values()];
  const retrievalStrategy = hasFacets && opts.referenceMbid
    ? 'hnsw_l2+facets+layer_a_cf'
    : hasFacets
    ? 'hnsw_l2+facets'
    : opts.referenceMbid
    ? 'hnsw_l2+layer_a_cf'
    : 'hnsw_l2';

  if (mergedRows.length === 0) {
    return { candidates: [], channelById, channelCounts, retrievalStrategy };
  }

  const tagsByTrack = await fetchTagsForTracks(
    sql,
    mergedRows.map((r) => String(r.id))
  );
  return {
    candidates: mergedRows.map((r) => mapTrackRow(r, tagsByTrack)),
    channelById,
    channelCounts,
    retrievalStrategy,
  };
}

export async function retrieveCandidatesFromNeon(opts: {
  databaseUrl: string;
  emotionVector: number[];
  musicalVector: number[];
  genrePreferences?: string[];
  languagePreferences?: string[];
  countryPreferences?: string[];
  eraDecade?: number | null;
  referenceMbid?: string | null;
  limit?: number;
  maxSadness?: number | null;
  maxTempoBpm?: number | null;
}): Promise<CandidateTrack[]> {
  const { candidates } = await retrieveCandidatesWithTraceFromNeon(opts);
  return candidates;
}

async function queueMissingLayerAGaps(
  sql: ReturnType<typeof neon<false, false>>,
  opts: { genres: string[]; langs: string[]; countries: string[]; eraDecade: number | null }
): Promise<void> {
  const conds = ['gr.layer_b_track_id IS NULL'];
  const params: unknown[] = [];
  if (opts.genres.length > 0) {
    params.push(opts.genres);
    conds.push(`gr.tags && $${params.length}::text[]`);
  }
  if (opts.langs.length > 0) {
    params.push(opts.langs);
    conds.push(`LOWER(gr.language) = ANY($${params.length}::text[])`);
  }
  if (opts.countries.length > 0) {
    params.push(opts.countries);
    conds.push(`UPPER(gr.artist_country) = ANY($${params.length}::text[])`);
  }
  if (typeof opts.eraDecade === 'number') {
    params.push(opts.eraDecade - 2, opts.eraDecade + 11);
    conds.push(`gr.release_year BETWEEN $${params.length - 1} AND $${params.length}`);
  }
  if (params.length === 0) return;

  await sql.query(
    `
    INSERT INTO enrichment_queue (mbid, priority, status)
    SELECT gr.mbid, 1, 'pending'
    FROM global_recordings gr
    WHERE ${conds.join(' AND ')}
    ORDER BY gr.listenbrainz_listens DESC
    LIMIT 12
    ON CONFLICT (mbid) DO UPDATE
      SET priority = enrichment_queue.priority + 1
    `,
    params
  );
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

function isArtistMatch(hint: string, candidateArtist: string): boolean {
  const h = normalizeText(hint);
  const c = normalizeText(candidateArtist);
  if (!h || !c) return false;
  if (h === c) return true;
  if (h.length >= 3 && (c.includes(h) || h.includes(c))) return true;
  return tokenSimilarity(h, c) >= 0.55;
}

export async function findReferenceTrackInNeon(opts: {
  databaseUrl: string;
  normalizedTitle?: string | null;
  artistHint?: string | null;
  promptText?: string;
}): Promise<CandidateTrack | null> {
  const targetTitle = opts.normalizedTitle?.trim().toLowerCase() || '';
  if (!targetTitle) return null;

  const sql = neon(opts.databaseUrl);
  const candidates = (await sql.query(
    `
    SELECT t.id, a.name AS artist_name, t.version_tag
    FROM tracks t
    JOIN artists a ON a.id = t.artist_id
    WHERE t.normalized_title = $1
      AND t.is_catalogue_active = true
    LIMIT 10
    `,
    [targetTitle]
  )) as Array<{ id: string; artist_name: string; version_tag: string }>;

  if (candidates.length === 0) return null;

  let chosenId: string | null = null;
  if (opts.artistHint?.trim()) {
    const matched = candidates
      .filter((c) => isArtistMatch(opts.artistHint!, String(c.artist_name)))
      .sort(
        (a, b) =>
          tokenSimilarity(opts.artistHint!, String(b.artist_name)) -
          tokenSimilarity(opts.artistHint!, String(a.artist_name))
      );
    // Reject wrong-artist covers instead of silently selecting them.
    if (matched.length === 0) return null;
    chosenId = String(matched[0].id);
  } else {
    const orig = candidates.find((c) => c.version_tag === 'original') ?? candidates[0];
    chosenId = String(orig.id);
  }

  // Fetch directly by DB ID — never depends on pgvector search rank.
  return fetchTrackByIdFromNeon({
    databaseUrl: opts.databaseUrl,
    trackId: chosenId,
  });
}

export async function findReferenceTrackInLayerA(opts: {
  databaseUrl: string;
  normalizedTitle?: string | null;
  artistHint?: string | null;
}): Promise<CandidateTrack | null> {
  const targetTitle = opts.normalizedTitle?.trim().toLowerCase() || '';
  if (!targetTitle) return null;

  try {
    const sql = neon(opts.databaseUrl);
    const rows = (await sql.query(
      `
      SELECT mbid, title, artist_name, artist_country, language, release_year, duration_ms, isrc, tags, layer_b_track_id
      FROM global_recordings
      WHERE normalized_title = $1
      ORDER BY listenbrainz_listens DESC
      LIMIT 10
      `,
      [targetTitle]
    )) as Array<{
      mbid: string;
      title: string;
      artist_name: string;
      artist_country: string | null;
      language: string | null;
      release_year: number | null;
      duration_ms: number | null;
      isrc: string | null;
      tags: string[] | null;
      layer_b_track_id: string | null;
    }>;

    if (rows.length === 0) return null;

    const pool = opts.artistHint?.trim()
      ? rows.filter((r) => isArtistMatch(opts.artistHint!, String(r.artist_name)))
      : rows;
    if (pool.length === 0) return null;

    const top = pool[0];
    if (top.layer_b_track_id) {
      return fetchTrackByIdFromNeon({
        databaseUrl: opts.databaseUrl,
        trackId: String(top.layer_b_track_id),
      });
    }

    const anchor = buildExternalMetadataCandidateTrack({
      source: 'musicbrainz',
      id: String(top.mbid),
      title: String(top.title),
      artist: String(top.artist_name),
      releaseYear: top.release_year ?? undefined,
      durationMs: top.duration_ms ?? undefined,
      isrc: top.isrc ?? undefined,
      versionTag: 'original',
      tags: top.tags ?? [],
      confidence: 0.9,
    });
    anchor.source = 'layer_a_global';
    anchor.musicbrainzRecordingId = String(top.mbid);
    anchor.language = top.language ?? null;
    anchor.artistCountry = top.artist_country ?? null;
    return anchor;
  } catch {
    return null;
  }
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
