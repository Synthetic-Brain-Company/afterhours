import { NextResponse } from 'next/server';
import { generateStructuredWithFallback, getConfiguredProviderChain } from '@/lib/ai/factory';
import { AIProviderError } from '@/lib/ai/errors';
import {
  buildExtractionPrompt,
  DiscoverRequestSchema,
  GEMINI_PREFERENCE_RESPONSE_SCHEMA,
  PreferenceProfileSchema,
  type PreferenceProfile,
} from '@/lib/ai/schemas';
import { loadAIConfig } from '@/lib/config';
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

  const config = loadAIConfig();
  const chain = getConfiguredProviderChain(config);

  let mode: 'live_ai' | 'preview' = 'preview';
  let provider: string | null = null;
  let model: string | null = null;
  let fallbackTriggered = false;
  let profile: PreferenceProfile | null = null;
  let message =
    'No AI provider keys configured; used deterministic tags and reference matching.';

  if (chain.length > 0) {
    const extractionPrompt = buildExtractionPrompt(parsedInput.data);
    try {
      const extraction = await generateStructuredWithFallback({
        prompt: extractionPrompt,
        schema: PreferenceProfileSchema,
        config,
        options: {
          nativeSchema: GEMINI_PREFERENCE_RESPONSE_SCHEMA,
          timeoutMs: config.requestTimeoutMs,
          maxOutputTokens: config.maxOutputTokens,
          temperature: 0.2,
        },
      });
      mode = 'live_ai';
      provider = extraction.provider;
      model = extraction.model;
      fallbackTriggered = extraction.fallbackTriggered;
      profile = PreferenceProfileSchema.parse(extraction.data);
      message = fallbackTriggered
        ? `Extracted preferences via fallback provider (${provider}).`
        : `Extracted preferences via ${provider}.`;
    } catch (error) {
      const aiErr = error instanceof AIProviderError ? error : undefined;
      const isRateOrQuota =
        aiErr?.code === 'QUOTA_EXCEEDED' || aiErr?.code === 'RATE_LIMITED';

      return NextResponse.json(
        {
          error: isRateOrQuota
            ? 'Configured AI providers reached their quota or rate limit. Try again later or configure a fallback provider.'
            : 'Could not extract preferences from the configured AI providers.',
          code: aiErr?.code ?? 'PROVIDER_ERROR',
          latencyMs: Date.now() - startedAt,
        },
        {
          status: isRateOrQuota ? 429 : 503,
          headers: { 'Cache-Control': 'no-store' },
        }
      );
    }
  }

  const databaseUrl = process.env.DATABASE_URL;
  let recommendations = null;
  let spotify = null;

  if (databaseUrl) {
    try {
      recommendations = await runHybridRecommendationEngine({
        databaseUrl,
        prompt: parsedInput.data.prompt,
        moodTags: parsedInput.data.moodTags,
        regulationMode: parsedInput.data.regulationMode,
        constraints: parsedInput.data.constraints,
        profile,
        targetCount: 8,
      });

      spotify = await deliverSpotifyPlaylistOrFallback({
        playlistName: recommendations.referenceTrack
          ? `Afterhours · ${recommendations.referenceTrack.title}`
          : 'Afterhours · Listening Arc',
        description: `Emotion-sequenced (${recommendations.regulationMode} mode). Built with Afterhours.`,
        tracks: recommendations.tracks.map((t) => ({ title: t.title, artist: t.artist })),
      });

      // Log strictly non-identifying run telemetry (zero raw prompts, zero IP, zero cookies).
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
    } catch {
      // Keep API resilient if DB is temporarily unreachable; results fall back to preview safely.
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
