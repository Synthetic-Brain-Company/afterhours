export interface SpotifyAuthConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

export function loadSpotifyConfig(
  env: Record<string, string | undefined> = process.env
): SpotifyAuthConfig | null {
  const clientId = env.SPOTIFY_CLIENT_ID?.trim();
  const clientSecret = env.SPOTIFY_CLIENT_SECRET?.trim();
  const refreshToken = env.SPOTIFY_REFRESH_TOKEN?.trim();
  if (!clientId || !clientSecret || !refreshToken) return null;
  return { clientId, clientSecret, refreshToken };
}

interface TokenCacheEntry {
  accessToken: string;
  expiresAtMs: number;
}

let cachedToken: TokenCacheEntry | null = null;

export function clearSpotifyTokenCache(): void {
  cachedToken = null;
}

export async function getSpotifyAccessToken(
  config: SpotifyAuthConfig,
  fetchImpl: typeof fetch = fetch
): Promise<string> {
  const now = Date.now();
  if (cachedToken && cachedToken.expiresAtMs > now + 30_000) {
    return cachedToken.accessToken;
  }

  const credentials = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64');
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: config.refreshToken,
  });

  const response = await fetchImpl('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
    signal: AbortSignal.timeout(8_000),
  });

  if (!response.ok) {
    throw new Error(`Spotify token refresh failed with HTTP ${response.status}`);
  }

  const data = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Spotify token response did not include access_token');
  }

  cachedToken = {
    accessToken: data.access_token,
    expiresAtMs: now + (data.expires_in ?? 3600) * 1000,
  };
  return cachedToken.accessToken;
}
