import { NextResponse } from 'next/server';
import { generateStructuredWithFallback, getConfiguredProviderChain } from '@/lib/ai/factory';
import { AIProviderError } from '@/lib/ai/errors';
import {
  buildExtractionPrompt,
  DiscoverRequestSchema,
  GEMINI_PREFERENCE_RESPONSE_SCHEMA,
  PreferenceProfileSchema,
} from '@/lib/ai/schemas';
import { loadAIConfig } from '@/lib/config';
import { getClientKey, SlidingWindowRateLimiter } from '@/lib/privacy/rate-limit';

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

  if (chain.length === 0) {
    return NextResponse.json(
      {
        mode: 'preview',
        provider: null,
        model: null,
        fallbackTriggered: false,
        profile: null,
        message:
          'No AI provider API key and model are configured in .env.local yet. Showing deterministic preview extraction.',
        latencyMs: Date.now() - startedAt,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const prompt = buildExtractionPrompt(parsedInput.data);

  try {
    const extraction = await generateStructuredWithFallback({
      prompt,
      schema: PreferenceProfileSchema,
      config,
      options: {
        nativeSchema: GEMINI_PREFERENCE_RESPONSE_SCHEMA,
        timeoutMs: config.requestTimeoutMs,
        maxOutputTokens: config.maxOutputTokens,
        temperature: 0.2,
      },
    });

    // Note: Raw visitor description is intentionally discarded here and never logged or stored.
    return NextResponse.json(
      {
        mode: 'live_ai',
        provider: extraction.provider,
        model: extraction.model,
        fallbackTriggered: extraction.fallbackTriggered,
        profile: extraction.data,
        message: extraction.fallbackTriggered
          ? `Extracted preferences via fallback provider (${extraction.provider}).`
          : `Extracted preferences via ${extraction.provider}.`,
        latencyMs: Date.now() - startedAt,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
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
