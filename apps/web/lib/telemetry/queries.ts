import { neon } from '@neondatabase/serverless';

export function resolveDateWindow(opts?: { from?: string | null; to?: string | null; days?: number }) {
  const now = new Date();
  const to = opts?.to && !Number.isNaN(Date.parse(opts.to)) ? new Date(opts.to) : now;
  const days = Math.min(365, Math.max(1, opts?.days ?? 30));
  const from =
    opts?.from && !Number.isNaN(Date.parse(opts.from))
      ? new Date(opts.from)
      : new Date(to.getTime() - days * 86_400_000);
  return { from: from.toISOString(), to: to.toISOString() };
}

export async function getAdminOverview(opts: { databaseUrl?: string; from: string; to: string }) {
  const url = opts.databaseUrl ?? process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL missing.');
  const sql = neon(url);

  const [kpiRow] = (await sql.query(
    `
    SELECT
      COUNT(*)::int AS total_runs,
      COUNT(*) FILTER (WHERE r.created_at >= date_trunc('day', now()))::int AS runs_today,
      COUNT(*) FILTER (WHERE r.created_at >= now() - interval '7 days')::int AS runs_week,
      COUNT(*) FILTER (WHERE r.created_at >= $1::timestamptz AND r.created_at <= $2::timestamptz)::int AS runs_in_range,
      COUNT(*) FILTER (WHERE r.created_at >= $1::timestamptz AND r.created_at <= $2::timestamptz AND r.status = 'failed')::int AS error_runs,
      COUNT(*) FILTER (WHERE r.created_at >= $1::timestamptz AND r.created_at <= $2::timestamptz AND r.fallback_triggered = true)::int AS fallback_runs,
      COUNT(*) FILTER (WHERE r.created_at >= $1::timestamptz AND r.created_at <= $2::timestamptz AND r.playlist_status = 'created')::int AS playlist_created_runs,
      COALESCE(AVG(r.latency_ms) FILTER (WHERE r.created_at >= $1::timestamptz AND r.created_at <= $2::timestamptz), 0)::float AS avg_latency_ms
    FROM recommendation_runs r
    `,
    [opts.from, opts.to]
  )) as Array<Record<string, number>>;

  const [fbRow] = (await sql.query(
    `
    SELECT
      COUNT(f.id)::int AS feedback_count,
      COUNT(*) FILTER (WHERE f.thumbs = 'up')::int AS thumbs_up,
      COUNT(*) FILTER (WHERE f.thumbs = 'down')::int AS thumbs_down,
      AVG(f.rating)::float AS avg_rating
    FROM recommendation_feedback f
    JOIN recommendation_runs r ON r.id = f.run_id
    WHERE r.created_at >= $1::timestamptz AND r.created_at <= $2::timestamptz
    `,
    [opts.from, opts.to]
  )) as Array<{ feedback_count: number; thumbs_up: number; thumbs_down: number; avg_rating: number | null }>;

  const trend = (await sql.query(
    `
    SELECT
      to_char(date_trunc('day', r.created_at), 'YYYY-MM-DD') AS day,
      COUNT(*)::int AS runs,
      COUNT(*) FILTER (WHERE r.status = 'failed')::int AS errors,
      COUNT(*) FILTER (WHERE r.fallback_triggered = true)::int AS fallbacks,
      ROUND(AVG(f.rating)::numeric, 2)::float AS avg_rating
    FROM recommendation_runs r
    LEFT JOIN recommendation_feedback f ON f.run_id = r.id
    WHERE r.created_at >= $1::timestamptz AND r.created_at <= $2::timestamptz
    GROUP BY 1
    ORDER BY 1 ASC
    `,
    [opts.from, opts.to]
  )) as Array<{ day: string; runs: number; errors: number; fallbacks: number; avg_rating: number | null }>;

  const inRange = Math.max(kpiRow?.runs_in_range ?? 0, 0);
  const thumbsTotal = (fbRow?.thumbs_up ?? 0) + (fbRow?.thumbs_down ?? 0);
  const denom = Math.max(inRange, 1);

  return {
    totalRuns: kpiRow?.total_runs ?? 0,
    runsToday: kpiRow?.runs_today ?? 0,
    runsThisWeek: kpiRow?.runs_week ?? 0,
    runsInRange: inRange,
    feedbackCount: fbRow?.feedback_count ?? 0,
    positiveFeedbackPct: thumbsTotal > 0 ? Number((((fbRow?.thumbs_up ?? 0) / thumbsTotal) * 100).toFixed(1)) : null,
    negativeFeedbackPct: thumbsTotal > 0 ? Number((((fbRow?.thumbs_down ?? 0) / thumbsTotal) * 100).toFixed(1)) : null,
    avgVisitorRating: fbRow?.avg_rating !== null && fbRow?.avg_rating !== undefined ? Number(fbRow.avg_rating.toFixed(2)) : null,
    feedbackSubmissionRatePct: inRange > 0 ? Number((((fbRow?.feedback_count ?? 0) / denom) * 100).toFixed(1)) : 0,
    avgLatencyMs: Math.round(kpiRow?.avg_latency_ms ?? 0),
    errorRatePct: inRange > 0 ? Number((((kpiRow?.error_runs ?? 0) / denom) * 100).toFixed(1)) : 0,
    playlistSuccessRatePct: inRange > 0 ? Number((((kpiRow?.playlist_created_runs ?? 0) / denom) * 100).toFixed(1)) : 0,
    modelFallbackRatePct: inRange > 0 ? Number((((kpiRow?.fallback_runs ?? 0) / denom) * 100).toFixed(1)) : 0,
    trend,
  };
}

export interface AdminRunListItem {
  id: string;
  created_at: string;
  status: string;
  ai_provider: string | null;
  ai_model: string | null;
  model_version: string | null;
  inference_backend: string | null;
  fallback_triggered: boolean;
  algorithm_version: string;
  listening_mode: string | null;
  mood_regulation_mode: string | null;
  reference_resolved: boolean;
  prompt_consented: boolean;
  prompt_preview: string | null;
  candidate_count: number;
  result_count: number;
  playlist_status: string;
  latency_ms: number;
  warning_count: number;
  rating: number | null;
  thumbs: 'up' | 'down' | null;
}

export async function listAdminRuns(opts: {
  databaseUrl?: string;
  page?: number;
  pageSize?: number;
  from: string;
  to: string;
  q?: string;
  algorithmVersion?: string;
  model?: string;
  backend?: string;
  status?: string;
  listeningMode?: string;
  hasReference?: 'true' | 'false' | '';
  minRating?: number | null;
}) {
  const url = opts.databaseUrl ?? process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL missing.');
  const sql = neon(url);

  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, opts.pageSize ?? 25));
  const offset = (page - 1) * pageSize;

  const conds: string[] = ['r.created_at >= $1::timestamptz', 'r.created_at <= $2::timestamptz'];
  const params: unknown[] = [opts.from, opts.to];

  if (opts.algorithmVersion) {
    params.push(opts.algorithmVersion);
    conds.push(`r.algorithm_version = $${params.length}`);
  }
  if (opts.model) {
    params.push(opts.model);
    conds.push(`COALESCE(r.ai_model, 'rules') = $${params.length}`);
  }
  if (opts.backend) {
    params.push(opts.backend);
    conds.push(`COALESCE(r.inference_backend, 'rules') = $${params.length}`);
  }
  if (opts.status) {
    params.push(opts.status);
    conds.push(`r.status = $${params.length}`);
  }
  if (opts.listeningMode) {
    params.push(opts.listeningMode);
    conds.push(`r.listening_mode = $${params.length}`);
  }
  if (opts.hasReference === 'true') conds.push(`r.reference_resolved = true`);
  if (opts.hasReference === 'false') conds.push(`r.reference_resolved = false`);
  if (typeof opts.minRating === 'number' && Number.isFinite(opts.minRating)) {
    params.push(opts.minRating);
    conds.push(`f.rating >= $${params.length}`);
  }
  if (opts.q?.trim()) {
    params.push(`%${opts.q.trim()}%`);
    const p = `$${params.length}`;
    conds.push(`(r.id::text ILIKE ${p} OR COALESCE(r.prompt_preview, '') ILIKE ${p})`);
  }

  const whereSql = conds.join(' AND ');

  const [{ total }] = (await sql.query(
    `SELECT COUNT(*)::int AS total FROM recommendation_runs r LEFT JOIN recommendation_feedback f ON f.run_id = r.id WHERE ${whereSql}`,
    params
  )) as Array<{ total: number }>;

  const rows = (await sql.query(
    `
    SELECT
      r.id, r.created_at, r.status, r.ai_provider, r.ai_model, r.model_version,
      r.inference_backend, r.fallback_triggered, r.algorithm_version, r.listening_mode,
      r.mood_regulation_mode, r.reference_resolved, r.prompt_consented, r.prompt_preview,
      r.candidate_count, r.result_count, r.playlist_status, r.latency_ms, r.warning_count,
      f.rating, f.thumbs
    FROM recommendation_runs r
    LEFT JOIN recommendation_feedback f ON f.run_id = r.id
    WHERE ${whereSql}
    ORDER BY r.created_at DESC
    LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `,
    [...params, pageSize, offset]
  )) as Array<Record<string, unknown>>;

  const typedRuns: AdminRunListItem[] = rows.map((r) => ({
    id: String(r.id),
    created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    status: String(r.status),
    ai_provider: r.ai_provider ? String(r.ai_provider) : null,
    ai_model: r.ai_model ? String(r.ai_model) : null,
    model_version: r.model_version ? String(r.model_version) : null,
    inference_backend: r.inference_backend ? String(r.inference_backend) : null,
    fallback_triggered: Boolean(r.fallback_triggered),
    algorithm_version: String(r.algorithm_version),
    listening_mode: r.listening_mode ? String(r.listening_mode) : null,
    mood_regulation_mode: r.mood_regulation_mode ? String(r.mood_regulation_mode) : null,
    reference_resolved: Boolean(r.reference_resolved),
    prompt_consented: Boolean(r.prompt_consented),
    prompt_preview: r.prompt_preview ? String(r.prompt_preview) : null,
    candidate_count: Number(r.candidate_count ?? 0),
    result_count: Number(r.result_count ?? 0),
    playlist_status: String(r.playlist_status),
    latency_ms: Number(r.latency_ms ?? 0),
    warning_count: Number(r.warning_count ?? 0),
    rating: r.rating !== null && r.rating !== undefined ? Number(r.rating) : null,
    thumbs: r.thumbs === 'up' || r.thumbs === 'down' ? r.thumbs : null,
  }));

  const filterMeta = (await sql.query(
    `
    SELECT
      ARRAY_REMOVE(ARRAY_AGG(DISTINCT algorithm_version), NULL) AS algorithms,
      ARRAY_REMOVE(ARRAY_AGG(DISTINCT COALESCE(ai_model, 'rules')), NULL) AS models
    FROM recommendation_runs
    `
  )) as Array<{ algorithms: string[]; models: string[] }>;

  return {
    runs: typedRuns,
    total,
    page,
    pageSize,
    filterOptions: {
      algorithms: filterMeta[0]?.algorithms ?? [],
      models: filterMeta[0]?.models ?? [],
    },
  };
}

export async function getAdminRunInspector(opts: { databaseUrl?: string; runId: string }) {
  const url = opts.databaseUrl ?? process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL missing.');
  const sql = neon(url);

  const runs = (await sql.query(
    `SELECT * FROM recommendation_runs WHERE id = $1::uuid LIMIT 1`,
    [opts.runId]
  )) as Array<Record<string, unknown>>;
  if (runs.length === 0) return null;

  const [traces, candidates, results, feedback, events] = await Promise.all([
    sql.query(`SELECT * FROM recommendation_traces WHERE run_id = $1::uuid LIMIT 1`, [opts.runId]),
    sql.query(
      `SELECT * FROM recommendation_candidates WHERE run_id = $1::uuid ORDER BY initial_rank ASC NULLS LAST, final_score DESC NULLS LAST`,
      [opts.runId]
    ),
    sql.query(
      `SELECT * FROM recommendation_results WHERE run_id = $1::uuid ORDER BY position ASC`,
      [opts.runId]
    ),
    sql.query(`SELECT * FROM recommendation_feedback WHERE run_id = $1::uuid LIMIT 1`, [opts.runId]),
    sql.query(`SELECT * FROM recommendation_events WHERE run_id = $1::uuid ORDER BY created_at ASC`, [opts.runId]),
  ]);

  return {
    run: runs[0],
    trace: traces[0] ?? null,
    candidates,
    results,
    feedback: feedback[0] ?? null,
    events,
  };
}

export async function getModelAndAlgorithmAnalytics(opts: {
  databaseUrl?: string;
  from: string;
  to: string;
  modelFilter?: string;
}) {
  const url = opts.databaseUrl ?? process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL missing.');
  const sql = neon(url);

  const modelParams: unknown[] = [opts.from, opts.to];
  let modelWhere = `r.created_at >= $1::timestamptz AND r.created_at <= $2::timestamptz`;
  if (opts.modelFilter) {
    modelParams.push(opts.modelFilter);
    modelWhere += ` AND COALESCE(r.ai_model, 'rules') = $${modelParams.length}`;
  }

  const [byModel, byBackend, byAlgorithm, byListeningMode, byChannel, trackPerf, coverageRow, genreRows, emotionRows] =
    await Promise.all([
      sql.query(
        `
        SELECT
          COALESCE(r.ai_model, 'deterministic-rules') AS model,
          COALESCE(r.model_version, 'default') AS model_version,
          COUNT(*)::int AS runs,
          COUNT(*) FILTER (WHERE r.status = 'failed')::int AS failed_runs,
          COUNT(*) FILTER (WHERE r.fallback_triggered)::int AS fallback_runs,
          ROUND(AVG((t.browser_ai_json->>'init_time_ms')::numeric), 1)::float AS avg_init_ms,
          ROUND(AVG((t.browser_ai_json->>'inference_time_ms')::numeric), 1)::float AS avg_inference_ms,
          ROUND(AVG(f.rating)::numeric, 2)::float AS avg_rating,
          COUNT(f.id)::int AS feedback_n
        FROM recommendation_runs r
        LEFT JOIN recommendation_traces t ON t.run_id = r.id
        LEFT JOIN recommendation_feedback f ON f.run_id = r.id
        WHERE ${modelWhere}
        GROUP BY 1, 2
        ORDER BY runs DESC
        `,
        modelParams
      ),
      sql.query(
        `
        SELECT
          COALESCE(r.inference_backend, 'unknown') AS backend,
          COUNT(*)::int AS runs,
          COUNT(*) FILTER (WHERE r.fallback_triggered)::int AS fallback_runs,
          ROUND(AVG(r.latency_ms)::numeric, 0)::int AS avg_latency_ms
        FROM recommendation_runs r
        WHERE ${modelWhere}
        GROUP BY 1
        ORDER BY runs DESC
        `,
        modelParams
      ),
      sql.query(
        `
        SELECT
          r.algorithm_version,
          COUNT(*)::int AS runs,
          COUNT(f.id)::int AS feedback_n,
          ROUND(AVG(f.rating)::numeric, 2)::float AS avg_rating,
          COUNT(*) FILTER (WHERE f.thumbs = 'up')::int AS thumbs_up,
          COUNT(*) FILTER (WHERE f.thumbs = 'down')::int AS thumbs_down,
          ROUND(AVG(r.candidate_count)::numeric, 1)::float AS avg_candidates,
          ROUND(AVG(r.latency_ms)::numeric, 0)::int AS avg_latency_ms
        FROM recommendation_runs r
        LEFT JOIN recommendation_feedback f ON f.run_id = r.id
        WHERE r.created_at >= $1::timestamptz AND r.created_at <= $2::timestamptz
        GROUP BY 1
        ORDER BY runs DESC
        `,
        [opts.from, opts.to]
      ),
      sql.query(
        `
        SELECT
          COALESCE(r.listening_mode, 'unknown') AS listening_mode,
          COALESCE(r.mood_regulation_mode, 'unknown') AS mood_regulation_mode,
          COUNT(*)::int AS runs,
          COUNT(f.id)::int AS feedback_n,
          ROUND(AVG(f.rating)::numeric, 2)::float AS avg_rating
        FROM recommendation_runs r
        LEFT JOIN recommendation_feedback f ON f.run_id = r.id
        WHERE r.created_at >= $1::timestamptz AND r.created_at <= $2::timestamptz
        GROUP BY 1, 2
        ORDER BY runs DESC
        `,
        [opts.from, opts.to]
      ),
      sql.query(
        `
        SELECT
          c.retrieval_channel,
          COUNT(*)::int AS candidates_seen,
          COUNT(*) FILTER (WHERE c.selected)::int AS selected_count,
          COUNT(*) FILTER (WHERE NOT c.hard_constraint_passed)::int AS constraint_rejections,
          ROUND(AVG(c.final_score)::numeric, 3)::float AS avg_score
        FROM recommendation_candidates c
        JOIN recommendation_runs r ON r.id = c.run_id
        WHERE r.created_at >= $1::timestamptz AND r.created_at <= $2::timestamptz
        GROUP BY 1
        ORDER BY candidates_seen DESC
        `,
        [opts.from, opts.to]
      ),
      sql.query(
        `
        SELECT
          res.track_id,
          MAX(res.title) AS title,
          MAX(res.artist) AS artist,
          COUNT(*)::int AS appearances,
          ROUND(AVG(res.feature_confidence)::numeric, 2)::float AS avg_confidence,
          COUNT(f.id)::int AS feedback_n,
          ROUND(AVG(f.rating)::numeric, 2)::float AS avg_rating,
          COUNT(*) FILTER (WHERE f.thumbs = 'up')::int AS thumbs_up,
          COUNT(*) FILTER (WHERE f.thumbs = 'down')::int AS thumbs_down
        FROM recommendation_results res
        JOIN recommendation_runs r ON r.id = res.run_id
        LEFT JOIN recommendation_feedback f ON f.run_id = r.id
        WHERE r.created_at >= $1::timestamptz AND r.created_at <= $2::timestamptz
        GROUP BY res.track_id
        ORDER BY appearances DESC, thumbs_up DESC
        LIMIT 40
        `,
        [opts.from, opts.to]
      ),
      sql.query(
        `
        SELECT
          (SELECT COUNT(*)::int FROM tracks WHERE is_catalogue_active = true) AS active_catalogue_tracks,
          COUNT(DISTINCT res.track_id)::int AS unique_tracks_recommended,
          COUNT(DISTINCT res.artist)::int AS unique_artists_recommended
        FROM recommendation_results res
        JOIN recommendation_runs r ON r.id = res.run_id
        WHERE r.created_at >= $1::timestamptz AND r.created_at <= $2::timestamptz
        `,
        [opts.from, opts.to]
      ),
      sql.query(
        `
        SELECT g AS genre, COUNT(*)::int AS count
        FROM recommendation_traces t
        JOIN recommendation_runs r ON r.id = t.run_id,
             jsonb_array_elements_text(COALESCE(t.request_payload_json->'requested_genres', '[]'::jsonb)) AS g
        WHERE ${modelWhere}
        GROUP BY 1
        ORDER BY 2 DESC
        LIMIT 15
        `,
        modelParams
      ),
      sql.query(
        `
        SELECT kv.key AS emotion, ROUND(AVG((kv.value)::numeric), 3)::float AS avg_intensity
        FROM recommendation_traces t
        JOIN recommendation_runs r ON r.id = t.run_id,
             jsonb_each_text(COALESCE(t.browser_ai_json->'extracted_emotions', '{}'::jsonb)) AS kv
        WHERE ${modelWhere}
        GROUP BY 1
        ORDER BY avg_intensity DESC
        `,
        modelParams
      ),
    ]);

  const cov = (coverageRow as Array<Record<string, number>>)[0] ?? {
    active_catalogue_tracks: 0,
    unique_tracks_recommended: 0,
    unique_artists_recommended: 0,
  };

  return {
    byModel,
    byBackend,
    byAlgorithm,
    byListeningMode,
    byChannel,
    trackPerformance: trackPerf,
    catalogueCoverage: {
      ...cov,
      coveragePct:
        cov.active_catalogue_tracks > 0
          ? Number(((cov.unique_tracks_recommended / cov.active_catalogue_tracks) * 100).toFixed(1))
          : 0,
    },
    genreDistribution: genreRows,
    emotionDistribution: emotionRows,
  };
}

export async function listAdminFeedback(opts: {
  databaseUrl?: string;
  page?: number;
  pageSize?: number;
  from: string;
  to: string;
  thumbs?: 'up' | 'down' | '';
  minRating?: number | null;
  maxRating?: number | null;
  algorithmVersion?: string;
  genre?: string;
}) {
  const url = opts.databaseUrl ?? process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL missing.');
  const sql = neon(url);

  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, opts.pageSize ?? 25));
  const offset = (page - 1) * pageSize;

  const conds: string[] = ['f.created_at >= $1::timestamptz', 'f.created_at <= $2::timestamptz'];
  const params: unknown[] = [opts.from, opts.to];

  if (opts.thumbs === 'up' || opts.thumbs === 'down') {
    params.push(opts.thumbs);
    conds.push(`f.thumbs = $${params.length}`);
  }
  if (typeof opts.minRating === 'number') {
    params.push(opts.minRating);
    conds.push(`f.rating >= $${params.length}`);
  }
  if (typeof opts.maxRating === 'number') {
    params.push(opts.maxRating);
    conds.push(`f.rating <= $${params.length}`);
  }
  if (opts.algorithmVersion) {
    params.push(opts.algorithmVersion);
    conds.push(`r.algorithm_version = $${params.length}`);
  }
  if (opts.genre) {
    params.push(opts.genre.toLowerCase());
    conds.push(`COALESCE(t.request_payload_json->'requested_genres', '[]'::jsonb) ? $${params.length}`);
  }

  const whereSql = conds.join(' AND ');
  const [{ total }] = (await sql.query(
    `SELECT COUNT(*)::int AS total FROM recommendation_feedback f JOIN recommendation_runs r ON r.id = f.run_id LEFT JOIN recommendation_traces t ON t.run_id = r.id WHERE ${whereSql}`,
    params
  )) as Array<{ total: number }>;

  const rows = (await sql.query(
    `
    SELECT
      f.id, f.run_id, f.thumbs, f.rating, f.comment, f.created_at, f.updated_at,
      r.algorithm_version, r.ai_model, r.inference_backend, r.prompt_consented, r.prompt_preview,
      COALESCE(
        (SELECT jsonb_agg(jsonb_build_object('position', res.position, 'title', res.title, 'artist', res.artist) ORDER BY res.position)
         FROM recommendation_results res WHERE res.run_id = f.run_id),
        '[]'::jsonb
      ) AS final_recommendations
    FROM recommendation_feedback f
    JOIN recommendation_runs r ON r.id = f.run_id
    LEFT JOIN recommendation_traces t ON t.run_id = r.id
    WHERE ${whereSql}
    ORDER BY f.created_at DESC
    LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `,
    [...params, pageSize, offset]
  )) as Array<Record<string, unknown>>;

  return { feedback: rows, total, page, pageSize };
}
