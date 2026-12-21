import { NextResponse } from 'next/server';
import { getConfiguredProviderChain, getQuotaTelemetrySnapshot } from '@/lib/ai/factory';
import { isProviderConfigured, loadAIConfig } from '@/lib/config';

export async function GET() {
  const config = loadAIConfig();
  const configuredChain = getConfiguredProviderChain(config);

  return NextResponse.json(
    {
      status: 'ok',
      phase: 3,
      ai: {
        primaryProvider: config.primaryProvider,
        fallbackProvider: config.fallbackProvider ?? null,
        configuredChain,
        providers: {
          gemini: isProviderConfigured(config, 'gemini'),
          groq: isProviderConfigured(config, 'groq'),
          openrouter: isProviderConfigured(config, 'openrouter'),
        },
        allowPaidOpenRouter: config.allowPaidOpenRouter,
        telemetry: getQuotaTelemetrySnapshot(),
      },
      spotify: {
        configured: Boolean(
          process.env.SPOTIFY_CLIENT_ID &&
            process.env.SPOTIFY_CLIENT_SECRET &&
            process.env.SPOTIFY_REFRESH_TOKEN
        ),
        mode: 'fallback_search_links',
      },
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
