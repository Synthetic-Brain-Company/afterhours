import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { neon } from '@neondatabase/serverless';
import { signFeedbackToken } from '@/lib/telemetry/feedback-token';
import { buildWeeklyDatasetExport } from '@/lib/telemetry/export';
import {
  getAdminOverview,
  getAdminRunInspector,
  listAdminFeedback,
  listAdminRuns,
  resolveDateWindow,
} from '@/lib/telemetry/queries';
import { runRetentionCleanup } from '@/lib/telemetry/retention';
import { finalizeRecommendationRun, startRecommendationRun } from '@/lib/telemetry/runs';

const databaseUrl = process.env.DATABASE_URL;

test('live Neon trace persistence, failed run logging, feedback, pagination, aggregation, export, and retention cleanup', { skip: !databaseUrl }, async () => {
  const dbUrl = databaseUrl;
  const sql = neon(dbUrl);
  const okRunId = randomUUID();
  const failedRunId = randomUUID();
  const trackUuid = randomUUID();

  try {
    // 1. Start + finalize complete run with consented prompt (containing PII to verify redaction) & candidate traces
    const started = await startRecommendationRun({
      databaseUrl: dbUrl,
      runId: okRunId,
      aiProvider: 'transformers-wasm',
      aiModel: 'Xenova/all-MiniLM-L6-v2',
      modelVersion: 'q8-v1',
      inferenceBackend: 'wasm',
      fallbackTriggered: false,
      algorithmVersion: 'hybrid-v2-calibrated',
      catalogueVersion: 'two-layer-v1',
      listeningMode: 'reference',
      moodRegulationMode: 'maintain',
      promptConsented: true,
      rawPrompt: 'Long Blue Light for user@example.com without depressing tracks',
    });
    assert.equal(started, true);

    const finalized = await finalizeRecommendationRun({
      databaseUrl: dbUrl,
      runId: okRunId,
      status: 'completed',
      referenceResolved: true,
      candidateCount: 2,
      resultCount: 1,
      playlistStatus: 'fallback_links',
      spotifyFallbackStatus: 'unavailable_no_premium',
      playlistUrl: null,
      latencyMs: 310,
      promptConsented: true,
      rawPrompt: 'Long Blue Light for user@example.com without depressing tracks',
      requestSummary: {
        listeningMode: 'reference',
        moodRegulationMode: 'maintain',
        moodTags: ['nostalgia'],
        constraints: { avoidExcessiveSadness: true },
        profile: null,
      },
      diagnostic: null,
      engineTrace: {
        algorithmVersion: 'hybrid-v2-calibrated',
        catalogueVersion: 'two-layer-v1',
        listeningMode: 'reference',
        emotionQueryVector: Array(11).fill(0.5),
        musicalQueryVector: Array(16).fill(0.5),
        retrievalStrategy: 'hnsw_l2+facets',
        channelCounts: { vector_knn: 2, facet_match: 0, layer_a_cf: 0, reference_direct: 0, total_unique: 2 },
        referenceResolution: {
          requestedTitle: 'Long Blue Light',
          requestedArtist: 'Leif Vollebekk',
          resolved: true,
          source: 'catalogue',
          resolvedTrackId: trackUuid,
          resolvedMbid: null,
          resolvedTitle: 'Long Blue Light',
          resolvedArtist: 'Leif Vollebekk',
        },
        missingFeatureStats: { missingLanguage: 0, missingCountry: 0, missingYear: 0, missingIsrc: 0, missingLyrical: 2 },
        candidates: [
          {
            trackId: trackUuid,
            mbid: null,
            title: 'Long Blue Light',
            artist: 'Leif Vollebekk',
            dataSource: 'acousticbrainz',
            enrichmentLevel: 'layer_b_acoustic',
            featureConfidence: 0.88,
            retrievalChannel: 'vector_knn',
            retrievalRank: 1,
            initialRank: 1,
            rerankedRank: 1,
            finalPosition: 1,
            selected: true,
            rejectionReason: null,
            emotionalSimilarity: 0.91,
            musicalSimilarity: 0.86,
            genreSimilarity: 1,
            languageRegionMatch: null,
            eraMatch: null,
            lyricalSimilarity: null,
            hardConstraintPassed: true,
            softPenalty: 0,
            missingFeatureCount: 1,
            discoveryContribution: 0.5,
            finalScore: 0.89,
            scoringBreakdownJson: { emotional: 0.91 },
            diversityDecision: 'selected_anchor',
            sequencingDecision: 'open_anchor:maintain',
            selectionReason: 'Reference anchor recording.',
          },
          {
            trackId: randomUUID(),
            mbid: null,
            title: 'Rejected Bleak Song',
            artist: 'Someone',
            dataSource: 'acousticbrainz',
            enrichmentLevel: 'layer_b_acoustic',
            featureConfidence: 0.8,
            retrievalChannel: 'vector_knn',
            retrievalRank: 2,
            initialRank: 2,
            rerankedRank: null,
            finalPosition: null,
            selected: false,
            rejectionReason: 'exceeds_max_sadness (0.91 > 0.50)',
            emotionalSimilarity: null,
            musicalSimilarity: null,
            genreSimilarity: null,
            languageRegionMatch: null,
            eraMatch: null,
            lyricalSimilarity: null,
            hardConstraintPassed: false,
            softPenalty: 0,
            missingFeatureCount: 2,
            discoveryContribution: 0,
            finalScore: null,
            scoringBreakdownJson: null,
            diversityDecision: 'rejected_hard_constraint',
            sequencingDecision: null,
            selectionReason: null,
          },
        ],
        resultSnapshots: [
          {
            position: 1,
            trackId: trackUuid,
            musicbrainzRecordingId: null,
            isrc: null,
            spotifyTrackId: null,
            title: 'Long Blue Light',
            artist: 'Leif Vollebekk',
            album: 'New Ways',
            releaseYear: 2019,
            tempoBpm: 76,
            score: 0.89,
            featureConfidence: 0.88,
            selectionReason: 'Reference anchor recording.',
            transitionNote: 'Anchor open',
            spotifySearchUrl: 'https://open.spotify.com/search/Long%20Blue%20Light',
            dataLicense: 'cc0-metadata-acousticbrainz',
            labelStatus: 'machine',
          },
        ],
        events: [],
      },
    });
    assert.equal(finalized.traceSaved, true);

    // 2. Record failed run cleanly
    await startRecommendationRun({
      databaseUrl: dbUrl,
      runId: failedRunId,
      aiProvider: 'deterministic-rules',
      aiModel: null,
      modelVersion: 'rules-v1',
      inferenceBackend: 'rules',
      fallbackTriggered: true,
      algorithmVersion: 'hybrid-v2-calibrated',
      catalogueVersion: 'two-layer-v1',
      listeningMode: 'mood',
      moodRegulationMode: 'change',
      promptConsented: false,
      rawPrompt: null,
    });
    await finalizeRecommendationRun({
      databaseUrl: dbUrl,
      runId: failedRunId,
      status: 'failed',
      referenceResolved: false,
      candidateCount: 0,
      resultCount: 0,
      playlistStatus: 'error',
      spotifyFallbackStatus: null,
      playlistUrl: null,
      latencyMs: 55,
      errorCode: 'TEST_SIMULATED_FAILURE',
      errorMessage: 'Simulated engine outage',
      promptConsented: false,
      rawPrompt: null,
      requestSummary: {
        listeningMode: 'mood',
        moodRegulationMode: 'change',
        moodTags: [],
        constraints: {},
        profile: null,
      },
      diagnostic: null,
      engineTrace: null,
      extraEvents: [{ stage: 'engine', level: 'error', code: 'TEST_SIMULATED_FAILURE', message: 'Outage' }],
    });

    // 3. Submit feedback + verify signed token
    const token = signFeedbackToken(okRunId);
    assert.ok(token.startsWith('v1.'));
    await sql.query(
      `INSERT INTO recommendation_feedback (run_id, thumbs, rating, comment, comment_redacted, expires_at)
       VALUES ($1::uuid, 'up', 9, 'Contact me at test@example.com', false, now() + interval '90 days')`,
      [okRunId]
    );

    // 4. Verify inspector, overview, pagination, feedback inbox, export redaction, and retention purge
    const insp = await getAdminRunInspector({ databaseUrl: dbUrl, runId: okRunId });
    assert.ok(insp);
    assert.equal(insp.candidates.length, 2);
    assert.equal(insp.results.length, 1);
    assert.equal(String(insp.trace?.raw_prompt ?? '').includes('user@example.com'), false);

    const win = resolveDateWindow({ days: 7 });
    const overview = await getAdminOverview({ databaseUrl: dbUrl, ...win });
    assert.ok(overview.totalRuns >= 2);

    const page1 = await listAdminRuns({ databaseUrl: dbUrl, ...win, page: 1, pageSize: 1 });
    assert.equal(page1.runs.length, 1);
    assert.ok(page1.total >= 2);

    const fbInbox = await listAdminFeedback({ databaseUrl: dbUrl, ...win, thumbs: 'up', minRating: 8 });
    assert.ok(fbInbox.feedback.some((f) => f.run_id === okRunId));

    const exported = await buildWeeklyDatasetExport({ databaseUrl: dbUrl, ...win });
    const exportedOk = exported.runs.find((r) => r.run_id === okRunId);
    assert.ok(exportedOk);
    assert.equal(exportedOk.feedback?.comment?.includes('test@example.com'), false);
    assert.match(exportedOk.feedback?.comment ?? '', /\[redacted-email\]/);

    // Force prompt expiry on okRunId in the past and verify retention purges ONLY prompt, keeping run row!
    await sql.query(
      `UPDATE recommendation_traces SET prompt_expires_at = now() - interval '1 hour' WHERE run_id = $1::uuid`,
      [okRunId]
    );
    const cleanup = await runRetentionCleanup({ databaseUrl: dbUrl });
    assert.ok(cleanup.promptsPurged >= 1);

    const [afterRun] = await sql.query(
      `SELECT prompt_preview FROM recommendation_runs WHERE id = $1::uuid`,
      [okRunId]
    );
    assert.equal(afterRun.prompt_preview, null);
  } finally {
    await sql.query(`DELETE FROM recommendation_runs WHERE id = ANY($1::uuid[])`, [[okRunId, failedRunId]]);
  }
});
