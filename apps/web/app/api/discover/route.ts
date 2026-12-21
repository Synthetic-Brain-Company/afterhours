import { NextResponse } from 'next/server';
import { DiscoverRequestSchema } from '@/lib/ai/schemas';
import { getClientKey, SlidingWindowRateLimiter } from '@/lib/privacy/rate-limit';
import { ALGORITHM_VERSION, runHybridRecommendationEngine } from '@/lib/recommendation/engine';
import { recordRecommendationRun } from '@/lib/recommendation/retrieve';
import { deliverSpotifyPlaylistOrFallback } from '@/lib/spotify/fallback';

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
  const engineUsed = parsedInput.data.engineUsed ?? 'deterministic-rules';
  const modelId = parsedInput.data.modelId ?? null;
  const fallbackTriggered = engineUsed === 'deterministic-rules';
  const mode = profile ? 'in_browser' : 'preview';
  const provider = engineUsed;
  const model = modelId;
  const message =
    engineUsed === 'transformers-webgpu'
      ? 'Preferences extracted in-browser via WebGPU.'
      : engineUsed === 'transformers-wasm'
      ? 'Preferences extracted in-browser via WebAssembly.'
      : 'Preferences extracted on-device via lightweight rules.';

  const databaseUrl = process.env.DATABASE_URL;
  let recommendations = null;
  let spotify = null;

  if (databaseUrl) {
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
      try {
        recommendations = await runHybridRecommendationEngine(engineOpts);
      } catch {
        // Retry once transparently for Neon scale-to-zero cold-start hiccups.
        recommendations = await runHybridRecommendationEngine(engineOpts);
      }

      spotify = await deliverSpotifyPlaylistOrFallback({
        playlistName: recommendations.referenceTrack
          ? `Afterhours · ${recommendations.referenceTrack.title}`
          : 'Afterhours · Listening Arc',
        description: `Emotion-sequenced (${recommendations.regulationMode} mode). Built with Afterhours.`,
        tracks: recommendations.tracks.map((t) => ({ title: t.title, artist: t.artist })),
      });

      // Strictly non-identifying telemetry only (no raw prompt, no IP, no cookies).
      await recordRecommendationRun({
        databaseUrl,
        aiProvider: provider,
        aiModel: model,
        fallbackTriggered,
        algorithmVersion: ALGORITHM_VERSION,
        moodRegulationMode: recommendations.regulationMode,
        referenceResolved: recommendations.referenceResolved,
        candidateCount: recommendations.candidateCount,
        resultCount: recommendations.tracks.length,
        playlistStatus: spotify.status === 'created' ? 'created' : 'fallback_links',
        latencyMs: Date.now() - startedAt,
      }).catch(() => {
        // Non-fatal telemetry write failure must not break visitor responses.
      });
    } catch (err) {
      console.error(
        '[discover] recommendation engine failed:',
        err instanceof Error ? err.message : String(err)
      );
      recommendations = null;
    }
  }

  return NextResponse.json(
    {
      mode,
      provider,
      model,
      fallbackTriggered,
      profile,
      recommendations,
      spotify,
      message,
      latencyMs: Date.now() - startedAt,
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
