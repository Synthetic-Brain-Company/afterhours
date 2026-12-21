import { NextResponse } from 'next/server';
import { loadAppConfig } from '@/lib/config';

export async function GET() {
  const config = loadAppConfig();

  return NextResponse.json(
    {
      status: 'ok',
      phase: 7,
      ai: {
        mode: config.aiMode,
        engine: config.aiEngine,
        model: config.defaultModelId,
        externalInferenceApis: config.externalInferenceApis,
      },
      database: {
        configured: Boolean(process.env.DATABASE_URL),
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
