import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { DiscoverRequestSchema } from '@/lib/ai/schemas';
import { getClientKey, SlidingWindowRateLimiter } from '@/lib/privacy/rate-limit';
import {
  ALGORITHM_VERSION,
  CATALOGUE_VERSION,
  type EngineRecommendationOutput,
  runHybridRecommendationEngine,
} from '@/lib/recommendation/engine';
import { deliverSpotifyPlaylistOrFallback } from '@/lib/spotify/fallback';
import { signFeedbackToken } from '@/lib/telemetry/feedback-token';
import { finalizeRecommendationRun, startRecommendationRun } from '@/lib/telemetry/runs';

const rateLimiter = new SlidingWindowRateLimiter(15, 60_000);

export async function POST(request: Request) {
  const startedAt = Date.now();
  const clientKey = getClientKey(request);
  const limit = rateLimiter.check(clientKey);

  if (!limit.allowed) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.resetMs / 1000));
    return NextResponse.json(
      {
        error: 'Too many requests. Wait briefly before trying again.',
        code: 'RATE_LIMITED',
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(retryAfterSec),
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Request body must be valid JSON.', code: 'INVALID_JSON' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const parsedInput = DiscoverRequestSchema.safeParse(body);
  if (!parsedInput.success) {
    return NextResponse.json(
      {
        error: parsedInput.error.issues[0]?.message ?? 'Invalid discovery input.',
        code: 'VALIDATION_ERROR',
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const profile = parsedInput.data.profile ?? null;
  const diagnostic = parsedInput.data.diagnostic ?? null;
  const promptConsented = Boolean(parsedInput.data.promptStorageConsent);
  const rawPromptForStorage = promptConsented ? (parsedInput.data.prompt ?? null) : null;

  const engineUsed = parsedInput.data.engineUsed ?? diagnostic?.inference_backend ?? 'deterministic-rules';
  const normalizedBackend =
    engineUsed === 'transformers-webgpu' || engineUsed === 'webgpu'
      ? 'webgpu'
      : engineUsed === 'transformers-wasm' || engineUsed === 'wasm'
      ? 'wasm'
      : 'rules';
  const modelId = parsedInput.data.modelId ?? diagnostic?.model_name ?? null;
  const fallbackTriggered =
    Boolean(diagnostic?.fallback_status.triggered) || normalizedBackend === 'rules';
  const mode = profile ? 'in_browser' : 'preview';
  const provider =
    engineUsed === 'transformers-webgpu' || engineUsed === 'transformers-wasm'
      ? engineUsed
      : diagnostic?.model_provider === 'transformers-js'
      ? normalizedBackend === 'webgpu'
        ? 'transformers-webgpu'
        : 'transformers-wasm'
      : 'deterministic-rules';
  const model = modelId;
  const message =
    provider === 'transformers-webgpu'
      ? 'Preferences extracted in-browser via WebGPU.'
      : provider === 'transformers-wasm'
      ? 'Preferences extracted in-browser via WebAssembly.'
      : 'Preferences extracted on-device via lightweight rules.';

  const listeningMode = profile?.reference_track
    ? parsedInput.data.moodTags.length > 0 || (profile.genre_hints.length ?? 0) > 0
      ? 'hybrid'
      : 'reference'
    : 'mood';

  const databaseUrl = process.env.DATABASE_URL;
  const runId = randomUUID();
  let publicRecommendations: Omit<EngineRecommendationOutput, 'trace'> | null = null;
  let spotify = null;
  let feedbackToken: string | null = null;
  let runPersisted = false;

  if (databaseUrl) {
    runPersisted = await startRecommendationRun({
      databaseUrl,
      runId,
      aiProvider: provider,
      aiModel: model,
      modelVersion: diagnostic?.model_version ?? null,
      inferenceBackend: normalizedBackend,
      fallbackTriggered,
      algorithmVersion: ALGORITHM_VERSION,
      catalogueVersion: CATALOGUE_VERSION,
      listeningMode,
      moodRegulationMode: parsedInput.data.regulationMode,
      promptConsented,
      rawPrompt: rawPromptForStorage,
    });

    const engineOpts = {
      databaseUrl,
      prompt: parsedInput.data.prompt ?? '',
      moodTags: parsedInput.data.moodTags,
      regulationMode: parsedInput.data.regulationMode,
      constraints: parsedInput.data.constraints,
      profile,
      targetCount: 8,
    };

    try {
      let fullOutput: EngineRecommendationOutput;
      try {
        fullOutput = await runHybridRecommendationEngine(engineOpts);
      } catch {
        // Retry once transparently for Neon scale-to-zero cold-start hiccups.
        fullOutput = await runHybridRecommendationEngine(engineOpts);
      }

      const { trace: engineTrace, ...restRecs } = fullOutput;
      publicRecommendations = restRecs;

      spotify = await deliverSpotifyPlaylistOrFallback({
        playlistName: fullOutput.referenceTrack
          ? `Afterhours · ${fullOutput.referenceTrack.title}`
          : 'Afterhours · Listening Arc',
        description: `Emotion-sequenced (${fullOutput.regulationMode} mode). Built with Afterhours.`,
        tracks: fullOutput.tracks.map((t) => ({ title: t.title, artist: t.artist })),
      });

      const hasWarnings = engineTrace.events.length > 0;
      const playlistStatus = spotify.status === 'created' ? 'created' : 'fallback_links';

      if (runPersisted) {
        await finalizeRecommendationRun({
          databaseUrl,
          runId,
          status: hasWarnings || fullOutput.tracks.length === 0 ? 'partial' : 'completed',
          referenceResolved: fullOutput.referenceResolved,
          candidateCount: fullOutput.candidateCount,
          resultCount: fullOutput.tracks.length,
          playlistStatus,
          spotifyFallbackStatus: spotify.status,
          playlistUrl: spotify.playlistUrl ?? null,
          latencyMs: Date.now() - startedAt,
          promptConsented,
          rawPrompt: rawPromptForStorage,
          requestSummary: {
            listeningMode: engineTrace.listeningMode,
            moodRegulationMode: fullOutput.regulationMode,
            moodTags: parsedInput.data.moodTags,
            constraints: parsedInput.data.constraints,
            profile,
          },
          diagnostic,
          engineTrace,
        }).catch(() => undefined);

        try {
          feedbackToken = signFeedbackToken(runId);
        } catch {
          feedbackToken = null;
        }
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.error('[discover] recommendation engine failed:', errMsg);
      if (runPersisted) {
        await finalizeRecommendationRun({
          databaseUrl,
          runId,
          status: 'failed',
          referenceResolved: false,
          candidateCount: 0,
          resultCount: 0,
          playlistStatus: 'error',
          spotifyFallbackStatus: null,
          playlistUrl: null,
          latencyMs: Date.now() - startedAt,
          errorCode: 'ENGINE_FAILURE',
          errorMessage: errMsg,
          promptConsented,
          rawPrompt: rawPromptForStorage,
          requestSummary: {
            listeningMode,
            moodRegulationMode: parsedInput.data.regulationMode,
            moodTags: parsedInput.data.moodTags,
            constraints: parsedInput.data.constraints,
            profile,
          },
          diagnostic,
          engineTrace: null,
          extraEvents: [
            {
              stage: 'engine',
              level: 'error',
              code: 'ENGINE_FAILURE',
              message: errMsg.slice(0, 220),
            },
          ],
        }).catch(() => undefined);
      }
      publicRecommendations = null;
    }
  }

  return NextResponse.json(
    {
      runId: runPersisted ? runId : null,
      feedbackToken,
      mode,
      provider,
      model,
      fallbackTriggered,
      profile,
      recommendations: publicRecommendations,
      spotify,
      message,
      latencyMs: Date.now() - startedAt,
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
