import { neon } from '@neondatabase/serverless';
import { redactPii } from './redact';

export const EXPORT_SCHEMA_VERSION = '1.0';

export interface ExportManifest {
  schema_version: string;
  export_date: string;
  date_range: { from: string; to: string };
  run_count: number;
  feedback_count: number;
  algorithm_versions: string[];
  model_versions: string[];
  missing_data_summary: {
    runs_without_trace: number;
    runs_without_prompt_consent: number;
    runs_without_feedback: number;
    tracks_missing_isrc: number;
  };
}

export interface ExportRunRecord {
  run_id: string;
  timestamp: string;
  status: string;
  algorithm_version: string;
  catalogue_version: string;
  ai_provider: string | null;
  model_name: string | null;
  model_version: string | null;
  inference_backend: string | null;
  fallback_triggered: boolean;
  listening_mode: string | null;
  mood_regulation_mode: string | null;
  reference_resolved: boolean;
  latency_ms: number;
  candidate_count: number;
  result_count: number;
  playlist_status: string;
  prompt_consented: boolean;
  request: Record<string, unknown> | null;
  browser_ai_diagnostics: Record<string, unknown> | null;
  engine_input: Record<string, unknown> | null;
  candidates_summary: Array<Record<string, unknown>>;
  final_recommendations: Array<Record<string, unknown>>;
  feedback: {
    thumbs: string | null;
    rating: number | null;
    comment: string | null;
    submitted_at: string;
  } | null;
}

export interface BuiltWeeklyExport {
  manifest: ExportManifest;
  runs: ExportRunRecord[];
}

function escapeCsvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Strips any residual PII from exported prompt/comment fields and excludes all
 * IP, cookie, auth-secret, or browser-fingerprint fields by construction.
 */
export async function buildWeeklyDatasetExport(opts: {
  databaseUrl?: string;
  from: string;
  to: string;
  limit?: number;
}): Promise<BuiltWeeklyExport> {
  const databaseUrl = opts.databaseUrl ?? process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL missing.');
  const sql = neon(databaseUrl);
  const limit = Math.min(Math.max(opts.limit ?? 1500, 1), 2500);

  const runRows = (await sql.query(
    `
    SELECT
      r.id, r.created_at, r.status, r.algorithm_version, r.catalogue_version,
      r.ai_provider, r.ai_model, r.model_version, r.inference_backend, r.fallback_triggered,
      r.listening_mode, r.mood_regulation_mode, r.reference_resolved, r.latency_ms,
      r.candidate_count, r.result_count, r.playlist_status, r.prompt_consented,
      t.raw_prompt, t.request_payload_json, t.browser_ai_json, t.engine_input_json,
      f.thumbs, f.rating, f.comment, f.created_at AS feedback_created_at
    FROM recommendation_runs r
    LEFT JOIN recommendation_traces t ON t.run_id = r.id
    LEFT JOIN recommendation_feedback f ON f.run_id = r.id
    WHERE r.created_at >= $1::timestamptz AND r.created_at <= $2::timestamptz
    ORDER BY r.created_at DESC
    LIMIT $3
    `,
    [opts.from, opts.to, limit]
  )) as Array<Record<string, unknown>>;

  const runIds = runRows.map((r) => String(r.id));
  const candMap = new Map<string, Array<Record<string, unknown>>>();
  const resMap = new Map<string, Array<Record<string, unknown>>>();
  let tracksMissingIsrc = 0;

  if (runIds.length > 0) {
    const [cands, results] = await Promise.all([
      sql.query(
        `
        SELECT
          run_id, title, artist, data_source, enrichment_level, feature_confidence,
          retrieval_channel, retrieval_rank, initial_rank, reranked_rank, final_position,
          selected, rejection_reason, emotional_similarity, musical_similarity,
          genre_similarity, language_region_match, era_match, lyrical_similarity,
          hard_constraint_passed, soft_penalty, missing_feature_count,
          discovery_contribution, final_score, diversity_decision, sequencing_decision
        FROM recommendation_candidates
        WHERE run_id = ANY($1::uuid[])
        ORDER BY run_id, initial_rank ASC NULLS LAST
        `,
        [runIds]
      ) as Promise<Array<Record<string, unknown>>>,
      sql.query(
        `
        SELECT
          run_id, position, title, artist, album, release_year, tempo_bpm, score,
          feature_confidence, selection_reason, transition_note, data_license, label_status, isrc
        FROM recommendation_results
        WHERE run_id = ANY($1::uuid[])
        ORDER BY run_id, position ASC
        `,
        [runIds]
      ) as Promise<Array<Record<string, unknown>>>,
    ]);

    for (const c of cands) {
      const rid = String(c.run_id);
      const list = candMap.get(rid) ?? [];
      if (list.length < 40) {
        const { run_id: _drop, ...rest } = c;
        list.push(rest);
        candMap.set(rid, list);
      }
    }

    for (const resRow of results) {
      if (!resRow.isrc) tracksMissingIsrc++;
      const rid = String(resRow.run_id);
      const list = resMap.get(rid) ?? [];
      const { run_id: _drop, ...rest } = resRow;
      list.push(rest);
      resMap.set(rid, list);
    }
  }

  const algos = new Set<string>();
  const models = new Set<string>();
  let feedbackCount = 0;
  let withoutTrace = 0;
  let withoutConsent = 0;

  const runs: ExportRunRecord[] = runRows.map((r) => {
    const rid = String(r.id);
    algos.add(String(r.algorithm_version));
    if (r.ai_model) models.add(String(r.ai_model));
    else if (r.inference_backend) models.add(String(r.inference_backend));

    if (!r.request_payload_json) withoutTrace++;
    const consented = Boolean(r.prompt_consented);
    if (!consented) withoutConsent++;

    const hasFeedback = r.thumbs !== null || r.rating !== null || r.comment !== null;
    if (hasFeedback) feedbackCount++;

    const rawPrompt = consented && typeof r.raw_prompt === 'string' ? redactPii(r.raw_prompt).text : null;
    const reqJson = (r.request_payload_json as Record<string, unknown> | null) ?? null;
    const request = reqJson ? { ...reqJson, consented_raw_prompt: rawPrompt } : null;

    const browserDiag = (r.browser_ai_json as Record<string, unknown> | null) ?? null;
    if (browserDiag && !consented && typeof browserDiag.parsed_clauses === 'object' && browserDiag.parsed_clauses) {
      const pc = { ...(browserDiag.parsed_clauses as Record<string, unknown>) };
      delete pc.positive_text;
      delete pc.negative_text;
      browserDiag.parsed_clauses = pc;
    }

    return {
      run_id: rid,
      timestamp: String(r.created_at),
      status: String(r.status),
      algorithm_version: String(r.algorithm_version),
      catalogue_version: String(r.catalogue_version ?? 'two-layer-v1'),
      ai_provider: r.ai_provider ? String(r.ai_provider) : null,
      model_name: r.ai_model ? String(r.ai_model) : null,
      model_version: r.model_version ? String(r.model_version) : null,
      inference_backend: r.inference_backend ? String(r.inference_backend) : null,
      fallback_triggered: Boolean(r.fallback_triggered),
      listening_mode: r.listening_mode ? String(r.listening_mode) : null,
      mood_regulation_mode: r.mood_regulation_mode ? String(r.mood_regulation_mode) : null,
      reference_resolved: Boolean(r.reference_resolved),
      latency_ms: Number(r.latency_ms ?? 0),
      candidate_count: Number(r.candidate_count ?? 0),
      result_count: Number(r.result_count ?? 0),
      playlist_status: String(r.playlist_status),
      prompt_consented: consented,
      request,
      browser_ai_diagnostics: browserDiag,
      engine_input: (r.engine_input_json as Record<string, unknown> | null) ?? null,
      candidates_summary: candMap.get(rid) ?? [],
      final_recommendations: resMap.get(rid) ?? [],
      feedback: hasFeedback
        ? {
            thumbs: r.thumbs ? String(r.thumbs) : null,
            rating: r.rating !== null ? Number(r.rating) : null,
            comment: typeof r.comment === 'string' ? redactPii(r.comment).text : null,
            submitted_at: String(r.feedback_created_at),
          }
        : null,
    };
  });

  const manifest: ExportManifest = {
    schema_version: EXPORT_SCHEMA_VERSION,
    export_date: new Date().toISOString(),
    date_range: { from: opts.from, to: opts.to },
    run_count: runs.length,
    feedback_count: feedbackCount,
    algorithm_versions: [...algos],
    model_versions: [...models],
    missing_data_summary: {
      runs_without_trace: withoutTrace,
      runs_without_prompt_consent: withoutConsent,
      runs_without_feedback: runs.length - feedbackCount,
      tracks_missing_isrc: tracksMissingIsrc,
    },
  };

  return { manifest, runs };
}

export function formatExportCsv(dataset: BuiltWeeklyExport): string {
  const header = [
    'run_id',
    'timestamp',
    'status',
    'algorithm_version',
    'model_name',
    'inference_backend',
    'fallback_triggered',
    'listening_mode',
    'mood_regulation_mode',
    'reference_resolved',
    'candidate_count',
    'result_count',
    'latency_ms',
    'playlist_status',
    'thumbs',
    'rating',
    'comment',
    'prompt_consented',
    'consented_prompt',
    'final_tracks_summary',
  ];

  const lines = [
    `# manifest=${JSON.stringify(dataset.manifest)}`,
    header.join(','),
  ];

  for (const r of dataset.runs) {
    const finalTracks = r.final_recommendations
      .map((t) => `${t.position}:${t.title} - ${t.artist} (${t.score})`)
      .join(' | ');
    const row = [
      r.run_id,
      r.timestamp,
      r.status,
      r.algorithm_version,
      r.model_name,
      r.inference_backend,
      r.fallback_triggered,
      r.listening_mode,
      r.mood_regulation_mode,
      r.reference_resolved,
      r.candidate_count,
      r.result_count,
      r.latency_ms,
      r.playlist_status,
      r.feedback?.thumbs ?? null,
      r.feedback?.rating ?? null,
      r.feedback?.comment ?? null,
      r.prompt_consented,
      r.request?.consented_raw_prompt ?? null,
      finalTracks,
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return lines.join('\n');
}

export function formatExportJsonl(dataset: BuiltWeeklyExport): string {
  const rows = [
    JSON.stringify({ type: 'manifest', ...dataset.manifest }),
    ...dataset.runs.map((r) => JSON.stringify({ type: 'run', ...r })),
  ];
  return rows.join('\n');
}
