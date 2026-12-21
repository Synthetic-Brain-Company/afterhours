import { neon } from '@neondatabase/serverless';
import { getRetentionConfig, type RetentionConfig } from './runs';

export interface RetentionCleanupResult {
  executedAt: string;
  config: RetentionConfig;
  promptsPurged: number;
  tracesDeleted: number;
  candidatesDeleted: number;
  eventsDeleted: number;
  feedbackDeleted: number;
}

/**
 * Enforces configurable retention windows while preserving aggregate rows in
 * `recommendation_runs` for long-term algorithm and latency comparisons.
 */
export async function runRetentionCleanup(opts?: {
  databaseUrl?: string;
  now?: Date;
  config?: RetentionConfig;
}): Promise<RetentionCleanupResult> {
  const databaseUrl = opts?.databaseUrl ?? process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to run retention cleanup.');
  }
  const sql = neon(databaseUrl);
  const now = opts?.now ?? new Date();
  const nowIso = now.toISOString();
  const config = opts?.config ?? getRetentionConfig();
  const traceCutoffIso = new Date(now.getTime() - config.traceDays * 86_400_000).toISOString();

  // 1. Purge expired consented raw prompts + clause text while keeping trace structure.
  const purgedPrompts = (await sql.query(
    `
    WITH updated_traces AS (
      UPDATE recommendation_traces
      SET raw_prompt = NULL,
          prompt_expires_at = NULL,
          browser_ai_json = browser_ai_json #- '{parsed_clauses,positive_text}' #- '{parsed_clauses,negative_text}'
      WHERE raw_prompt IS NOT NULL
        AND prompt_expires_at IS NOT NULL
        AND prompt_expires_at <= $1::timestamptz
      RETURNING run_id
    )
    UPDATE recommendation_runs
    SET prompt_preview = NULL
    WHERE id IN (SELECT run_id FROM updated_traces)
    RETURNING id
    `,
    [nowIso]
  )) as Array<{ id: string }>;

  // 2. Delete expired feedback rows.
  const deletedFeedback = (await sql.query(
    `DELETE FROM recommendation_feedback WHERE expires_at <= $1::timestamptz RETURNING id`,
    [nowIso]
  )) as Array<{ id: string }>;

  // 3. Delete expired detailed traces, candidates, and events (aggregate `recommendation_runs` kept).
  const deletedTraces = (await sql.query(
    `DELETE FROM recommendation_traces WHERE trace_expires_at <= $1::timestamptz RETURNING run_id`,
    [nowIso]
  )) as Array<{ run_id: string }>;

  const deletedCandidates = (await sql.query(
    `DELETE FROM recommendation_candidates WHERE created_at <= $1::timestamptz RETURNING id`,
    [traceCutoffIso]
  )) as Array<{ id: string }>;

  const deletedEvents = (await sql.query(
    `DELETE FROM recommendation_events WHERE created_at <= $1::timestamptz RETURNING id`,
    [traceCutoffIso]
  )) as Array<{ id: string }>;

  return {
    executedAt: nowIso,
    config,
    promptsPurged: purgedPrompts.length,
    tracesDeleted: deletedTraces.length,
    candidatesDeleted: deletedCandidates.length,
    eventsDeleted: deletedEvents.length,
    feedbackDeleted: deletedFeedback.length,
  };
}
