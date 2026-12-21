import { neon } from '@neondatabase/serverless';
import type { PreferenceProfile } from '@/lib/ai/schemas';
import type { BrowserAIDiagnostic } from '@/lib/browser-ai/schemas';
import type { EngineExecutionTrace, EngineTraceEvent } from '@/lib/recommendation/engine';
import { redactPii } from './redact';

export const TRACE_SCHEMA_VERSION = '1.0';

export interface RetentionConfig {
  traceDays: number;
  promptDays: number;
  feedbackDays: number;
}

function parseDays(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(3650, Math.round(n));
}

export function getRetentionConfig(): RetentionConfig {
  return {
    traceDays: parseDays(process.env.TRACE_RETENTION_DAYS, 90),
    promptDays: parseDays(process.env.PROMPT_RETENTION_DAYS, 30),
    feedbackDays: parseDays(process.env.FEEDBACK_RETENTION_DAYS, 90),
  };
}

export function sanitizeDiagnosticForStorage(
  diagnostic: BrowserAIDiagnostic | null | undefined,
  promptConsented: boolean
): Record<string, unknown> {
  if (!diagnostic) {
    return {
      trace_schema_version: TRACE_SCHEMA_VERSION,
      model_provider: 'unknown',
      note: 'Diagnostic payload omitted by client.',
    };
  }
  const cloned = structuredClone(diagnostic);
  if (!promptConsented) {
    delete cloned.parsed_clauses.positive_text;
    delete cloned.parsed_clauses.negative_text;
  } else {
    if (cloned.parsed_clauses.positive_text) {
      cloned.parsed_clauses.positive_text = redactPii(cloned.parsed_clauses.positive_text).text;
    }
    if (cloned.parsed_clauses.negative_text) {
      cloned.parsed_clauses.negative_text = redactPii(cloned.parsed_clauses.negative_text).text;
    }
  }
  return cloned as unknown as Record<string, unknown>;
}

export async function startRecommendationRun(opts: {
  databaseUrl: string;
  runId: string;
  aiProvider: string | null;
  aiModel: string | null;
  modelVersion: string | null;
  inferenceBackend: string | null;
  fallbackTriggered: boolean;
  algorithmVersion: string;
  catalogueVersion: string;
  listeningMode: string;
  moodRegulationMode: string;
  promptConsented: boolean;
  rawPrompt?: string | null;
}): Promise<boolean> {
  try {
    const sql = neon(opts.databaseUrl);
    const preview =
      opts.promptConsented && opts.rawPrompt
        ? redactPii(opts.rawPrompt).text.slice(0, 120)
        : null;

    const queryText = `
      INSERT INTO recommendation_runs (
        id, status, ai_provider, ai_model, model_version, inference_backend,
        fallback_triggered, algorithm_version, catalogue_version,
        listening_mode, mood_regulation_mode, prompt_consented, prompt_preview
      )
      VALUES ($1::uuid, 'processing', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      ON CONFLICT (id) DO NOTHING
    `;
    const queryParams = [
      opts.runId,
      opts.aiProvider,
      opts.aiModel,
      opts.modelVersion,
      opts.inferenceBackend,
      opts.fallbackTriggered,
      opts.algorithmVersion,
      opts.catalogueVersion,
      opts.listeningMode,
      opts.moodRegulationMode,
      opts.promptConsented,
      preview,
    ];

    try {
      await sql.query(queryText, queryParams);
    } catch {
      await new Promise((r) => setTimeout(r, 300));
      await sql.query(queryText, queryParams);
    }
    return true;
  } catch (err) {
    console.error('[telemetry] startRecommendationRun failed:', err instanceof Error ? err.message : String(err));
    return false;
  }
}

export async function finalizeRecommendationRun(opts: {
  databaseUrl: string;
  runId: string;
  status: 'completed' | 'partial' | 'failed';
  referenceResolved: boolean;
  candidateCount: number;
  resultCount: number;
  playlistStatus: string;
  spotifyFallbackStatus: string | null;
  playlistUrl: string | null;
  latencyMs: number;
  errorCode?: string | null;
  errorMessage?: string | null;
  promptConsented: boolean;
  rawPrompt?: string | null;
  requestSummary: {
    listeningMode: string;
    moodRegulationMode: string;
    moodTags: string[];
    constraints: Record<string, boolean>;
    profile: PreferenceProfile | null;
  };
  diagnostic: BrowserAIDiagnostic | null;
  engineTrace: EngineExecutionTrace | null;
  extraEvents?: EngineTraceEvent[];
}): Promise<{ traceSaved: boolean; partialWrite: boolean }> {
  const sql = neon(opts.databaseUrl);
  const retention = getRetentionConfig();
  const now = Date.now();
  const traceExpiresAt = new Date(now + retention.traceDays * 86_400_000).toISOString();
  const promptExpiresAt = opts.promptConsented
    ? new Date(now + retention.promptDays * 86_400_000).toISOString()
    : null;
  const safePrompt =
    opts.promptConsented && opts.rawPrompt ? redactPii(opts.rawPrompt).text.slice(0, 500) : null;

  const allEvents: EngineTraceEvent[] = [
    ...(opts.engineTrace?.events ?? []),
    ...(opts.extraEvents ?? []),
  ];
  const warningCount = allEvents.filter((e) => e.level === 'warn' || e.level === 'error').length;

  let partialWrite = false;

  try {
    await sql.query(
      `
      UPDATE recommendation_runs
      SET status = $2,
          reference_resolved = $3,
          candidate_count = $4,
          result_count = $5,
          playlist_status = $6,
          latency_ms = $7,
          error_code = $8,
          error_message = $9,
          warning_count = $10,
          updated_at = now()
      WHERE id = $1::uuid
      `,
      [
        opts.runId,
        opts.status,
        opts.referenceResolved,
        opts.candidateCount,
        opts.resultCount,
        opts.playlistStatus,
        opts.latencyMs,
        opts.errorCode ?? null,
        opts.errorMessage ? opts.errorMessage.slice(0, 280) : null,
        warningCount,
      ]
    );
  } catch {
    return { traceSaved: false, partialWrite: true };
  }

  // Build structured Stage A-D JSONB payload (trimmed, never storing giant duplicate track objects).
  const requestPayloadJson = {
    listening_mode: opts.requestSummary.listeningMode,
    mood_regulation_mode: opts.requestSummary.moodRegulationMode,
    reference_track: opts.requestSummary.profile?.reference_track?.title ?? null,
    reference_artist: opts.requestSummary.profile?.reference_track?.artist ?? null,
    requested_genres: opts.requestSummary.profile?.genre_hints ?? [],
    requested_languages: opts.requestSummary.profile?.language_hints ?? [],
    requested_countries: opts.requestSummary.profile?.country_hints ?? [],
    requested_era: opts.requestSummary.profile?.era_decade ?? null,
    positive_preferences: {
      mood_tags: opts.requestSummary.moodTags,
      desired_emotions: opts.requestSummary.profile?.desired_emotions ?? {},
      musical_preferences: opts.requestSummary.profile?.musical_preferences ?? {},
    },
    negative_preferences: opts.diagnostic?.negative_constraint_detection ?? {},
    hard_constraints: opts.requestSummary.constraints,
    soft_preferences: opts.requestSummary.profile?.summary ?? '',
  };

  const browserAiJson = sanitizeDiagnosticForStorage(opts.diagnostic, opts.promptConsented);

  const engineInputJson = opts.engineTrace
    ? {
        algorithm_version: opts.engineTrace.algorithmVersion,
        catalogue_version: opts.engineTrace.catalogueVersion,
        emotion_query_vector: opts.engineTrace.emotionQueryVector,
        musical_query_vector: opts.engineTrace.musicalQueryVector,
        retrieval_strategy: opts.engineTrace.retrievalStrategy,
        channel_counts: opts.engineTrace.channelCounts,
        reference_resolution: opts.engineTrace.referenceResolution,
        missing_feature_stats: opts.engineTrace.missingFeatureStats,
      }
    : { status: opts.status, error_code: opts.errorCode ?? null };

  const playlistResultJson = {
    playlist_status: opts.playlistStatus,
    spotify_fallback_status: opts.spotifyFallbackStatus,
    playlist_url: opts.playlistUrl,
    total_candidate_count: opts.candidateCount,
    final_result_count: opts.resultCount,
    errors_warnings: allEvents,
  };

  try {
    await sql.query(
      `
      INSERT INTO recommendation_traces (
        run_id, trace_schema_version, raw_prompt, prompt_expires_at, trace_expires_at,
        request_payload_json, browser_ai_json, engine_input_json, playlist_result_json
      )
      VALUES ($1::uuid, $2, $3, $4::timestamptz, $5::timestamptz, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb)
      ON CONFLICT (run_id) DO NOTHING
      `,
      [
        opts.runId,
        TRACE_SCHEMA_VERSION,
        safePrompt,
        promptExpiresAt,
        traceExpiresAt,
        JSON.stringify(requestPayloadJson),
        JSON.stringify(browserAiJson),
        JSON.stringify(engineInputJson),
        JSON.stringify(playlistResultJson),
      ]
    );
  } catch {
    partialWrite = true;
  }

  // Batch-insert candidate diagnostics in one round-trip (capped at 180 rows to keep payload bounded).
  if (opts.engineTrace && opts.engineTrace.candidates.length > 0) {
    const cappedCandidates = opts.engineTrace.candidates.slice(0, 180).map((c) => ({
      run_id: opts.runId,
      track_id: c.trackId,
      mbid: c.mbid,
      title: c.title,
      artist: c.artist,
      data_source: c.dataSource,
      enrichment_level: c.enrichmentLevel,
      feature_confidence: c.featureConfidence,
      retrieval_channel: c.retrievalChannel,
      retrieval_rank: c.retrievalRank,
      initial_rank: c.initialRank,
      reranked_rank: c.rerankedRank,
      final_position: c.finalPosition,
      selected: c.selected,
      rejection_reason: c.rejectionReason,
      emotional_similarity: c.emotionalSimilarity,
      musical_similarity: c.musicalSimilarity,
      genre_similarity: c.genreSimilarity,
      language_region_match: c.languageRegionMatch,
      era_match: c.eraMatch,
      lyrical_similarity: c.lyricalSimilarity,
      hard_constraint_passed: c.hardConstraintPassed,
      soft_penalty: c.softPenalty,
      missing_feature_count: c.missingFeatureCount,
      discovery_contribution: c.discoveryContribution,
      final_score: c.finalScore,
      scoring_breakdown_json: c.scoringBreakdownJson,
      diversity_decision: c.diversityDecision,
      sequencing_decision: c.sequencingDecision,
      selection_reason: c.selectionReason,
    }));

    try {
      await sql.query(
        `
        INSERT INTO recommendation_candidates (
          run_id, track_id, mbid, title, artist, data_source, enrichment_level,
          feature_confidence, retrieval_channel, retrieval_rank, initial_rank,
          reranked_rank, final_position, selected, rejection_reason,
          emotional_similarity, musical_similarity, genre_similarity,
          language_region_match, era_match, lyrical_similarity,
          hard_constraint_passed, soft_penalty, missing_feature_count,
          discovery_contribution, final_score, scoring_breakdown_json,
          diversity_decision, sequencing_decision, selection_reason
        )
        SELECT
          x.run_id, x.track_id, x.mbid, x.title, x.artist, x.data_source, x.enrichment_level,
          x.feature_confidence, x.retrieval_channel, x.retrieval_rank, x.initial_rank,
          x.reranked_rank, x.final_position, x.selected, x.rejection_reason,
          x.emotional_similarity, x.musical_similarity, x.genre_similarity,
          x.language_region_match, x.era_match, x.lyrical_similarity,
          x.hard_constraint_passed, x.soft_penalty, x.missing_feature_count,
          x.discovery_contribution, x.final_score, x.scoring_breakdown_json,
          x.diversity_decision, x.sequencing_decision, x.selection_reason
        FROM jsonb_to_recordset($1::jsonb) AS x(
          run_id uuid, track_id uuid, mbid uuid, title text, artist text,
          data_source text, enrichment_level text, feature_confidence real,
          retrieval_channel text, retrieval_rank integer, initial_rank integer,
          reranked_rank integer, final_position integer, selected boolean,
          rejection_reason text, emotional_similarity real, musical_similarity real,
          genre_similarity real, language_region_match real, era_match real,
          lyrical_similarity real, hard_constraint_passed boolean, soft_penalty real,
          missing_feature_count integer, discovery_contribution real, final_score real,
          scoring_breakdown_json jsonb, diversity_decision text,
          sequencing_decision text, selection_reason text
        )
        `,
        [JSON.stringify(cappedCandidates)]
      );
    } catch {
      partialWrite = true;
    }
  }

  // Batch-insert immutable result snapshots.
  if (opts.engineTrace && opts.engineTrace.resultSnapshots.length > 0) {
    const snapshots = opts.engineTrace.resultSnapshots.map((s) => ({
      run_id: opts.runId,
      position: s.position,
      track_id: s.trackId,
      musicbrainz_recording_id: s.musicbrainzRecordingId,
      isrc: s.isrc,
      spotify_track_id: s.spotifyTrackId,
      title: s.title,
      artist: s.artist,
      album: s.album,
      release_year: s.releaseYear,
      tempo_bpm: s.tempoBpm,
      score: s.score,
      feature_confidence: s.featureConfidence,
      selection_reason: s.selectionReason,
      transition_note: s.transitionNote,
      spotify_search_url: s.spotifySearchUrl,
      data_license: s.dataLicense,
      label_status: s.labelStatus,
    }));

    try {
      await sql.query(
        `
        INSERT INTO recommendation_results (
          run_id, position, track_id, musicbrainz_recording_id, isrc, spotify_track_id,
          title, artist, album, release_year, tempo_bpm, score, feature_confidence,
          selection_reason, transition_note, spotify_search_url, data_license, label_status
        )
        SELECT
          x.run_id, x.position, x.track_id, x.musicbrainz_recording_id, x.isrc, x.spotify_track_id,
          x.title, x.artist, x.album, x.release_year, x.tempo_bpm, x.score, x.feature_confidence,
          x.selection_reason, x.transition_note, x.spotify_search_url, x.data_license, x.label_status
        FROM jsonb_to_recordset($1::jsonb) AS x(
          run_id uuid, position integer, track_id uuid, musicbrainz_recording_id uuid,
          isrc text, spotify_track_id text, title text, artist text, album text,
          release_year smallint, tempo_bpm real, score real, feature_confidence real,
          selection_reason text, transition_note text, spotify_search_url text,
          data_license text, label_status text
        )
        ON CONFLICT (run_id, position) DO NOTHING
        `,
        [JSON.stringify(snapshots)]
      );
    } catch {
      partialWrite = true;
    }
  }

  if (partialWrite) {
    allEvents.push({
      stage: 'telemetry',
      level: 'warn',
      code: 'PARTIAL_TRACE_WRITE',
      message: 'One or more secondary trace tables failed during non-blocking write.',
    });
  }

  if (allEvents.length > 0) {
    try {
      const eventRows = allEvents.slice(0, 30).map((e) => ({
        run_id: opts.runId,
        stage: e.stage,
        level: e.level,
        code: e.code,
        message: e.message,
        details_json: e.details ?? null,
      }));
      await sql.query(
        `
        INSERT INTO recommendation_events (run_id, stage, level, code, message, details_json)
        SELECT x.run_id, x.stage, x.level, x.code, x.message, x.details_json
        FROM jsonb_to_recordset($1::jsonb) AS x(
          run_id uuid, stage text, level text, code text, message text, details_json jsonb
        )
        `,
        [JSON.stringify(eventRows)]
      );
    } catch {
      partialWrite = true;
    }
  }

  return { traceSaved: true, partialWrite };
}
