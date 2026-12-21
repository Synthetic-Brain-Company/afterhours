import { decryptSecret, encryptSecret } from '@/lib/security/crypto';
import {
  disconnectConnectedMusicAccount,
  getInternalConnectedAccountForUser,
  updateConnectedAccountTokens,
  type InternalConnectedMusicAccount,
} from './accounts-repo';

export const SPOTIFY_OAUTH_SCOPES = [
  'user-read-email',
  'playlist-modify-private',
  'playlist-modify-public',
] as const;

export const SPOTIFY_STATE_COOKIE = 'ah_spotify_oauth_state';

export interface SpotifyOAuthAppConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export function loadSpotifyOAuthConfig(
  env: Record<string, string | undefined> = process.env
): SpotifyOAuthAppConfig | null {
  const clientId = env.SPOTIFY_CLIENT_ID?.trim();
  const clientSecret = env.SPOTIFY_CLIENT_SECRET?.trim();
  const redirectUri = env.SPOTIFY_REDIRECT_URI?.trim();
  if (!clientId || !clientSecret || !redirectUri) return null;

  // Enforce strict redirect URI validation (https in prod, http only for loopback).
  let parsed: URL;
  try {
    parsed = new URL(redirectUri);
  } catch {
    throw new Error('SPOTIFY_REDIRECT_URI must be a valid absolute URL.');
  }
  const isLocalhost =
    parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocalhost)) {
    throw new Error('SPOTIFY_REDIRECT_URI must use HTTPS (except localhost/127.0.0.1).');
  }

  return { clientId, clientSecret, redirectUri: parsed.toString() };
}

export function buildSpotifyAuthorizeUrl(opts: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const url = new URL('https://accounts.spotify.com/authorize');
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', opts.clientId);
  url.searchParams.set('scope', SPOTIFY_OAUTH_SCOPES.join(' '));
  url.searchParams.set('redirect_uri', opts.redirectUri);
  url.searchParams.set('state', opts.state);
  url.searchParams.set('show_dialog', 'true');
  return url.toString();
}

export interface SpotifyTokenResponse {
  access_token: string;
  token_type: string;
  scope?: string;
  expires_in: number;
  refresh_token?: string;
}

export async function exchangeSpotifyCode(opts: {
  code: string;
  config: SpotifyOAuthAppConfig;
  fetchImpl?: typeof fetch;
}): Promise<SpotifyTokenResponse> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const creds = Buffer.from(`${opts.config.clientId}:${opts.config.clientSecret}`).toString('base64');
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: opts.code,
    redirect_uri: opts.config.redirectUri,
  });

  const res = await fetchImpl('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${creds}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
    signal: AbortSignal.timeout(8_000),
  });

  if (!res.ok) {
    throw new Error(`Spotify authorization code exchange failed with HTTP ${res.status}`);
  }
  const data = (await res.json()) as Partial<SpotifyTokenResponse>;
  if (!data.access_token || typeof data.expires_in !== 'number') {
    throw new Error('Spotify token response missing access_token or expires_in.');
  }
  return {
    access_token: data.access_token,
    token_type: data.token_type ?? 'Bearer',
    scope: data.scope,
    expires_in: data.expires_in,
    refresh_token: data.refresh_token,
  };
}

export async function fetchSpotifyProfile(opts: {
  accessToken: string;
  fetchImpl?: typeof fetch;
}): Promise<{ id: string; displayName: string | null; email: string | null }> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const res = await fetchImpl('https://api.spotify.com/v1/me', {
    headers: { Authorization: `Bearer ${opts.accessToken}` },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) {
    throw new Error(`Spotify profile fetch failed with HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    id?: string;
    display_name?: string | null;
    email?: string | null;
  };
  if (!data.id) {
    throw new Error('Spotify profile response missing user id.');
  }
  return {
    id: data.id,
    displayName: data.display_name ?? null,
    email: data.email ?? null,
  };
}

/**
 * Single-flight refresh map keyed by `<userId>:spotify` so concurrent API calls
 * for the same user share one refresh request instead of racing rotated refresh tokens.
 */
const inflightRefreshes = new Map<string, Promise<string>>();

export class SpotifyReconnectRequiredError extends Error {
  constructor(message = 'Spotify connection expired or was revoked. Reconnect Spotify in Account settings.') {
    super(message);
    this.name = 'SpotifyReconnectRequiredError';
  }
}

export interface TokenRefreshDeps {
  config: SpotifyOAuthAppConfig;
  getAccount?: (userId: string) => Promise<InternalConnectedMusicAccount | null>;
  saveTokens?: (input: {
    userId: string;
    accessTokenEncrypted: string;
    refreshTokenEncrypted?: string | null;
    tokenExpiresAt: Date | null;
    scopes?: string[];
  }) => Promise<void>;
  disconnect?: (userId: string) => Promise<void>;
  encryptionKey?: string;
  fetchImpl?: typeof fetch;
  nowMs?: number;
}

export async function getValidUserSpotifyAccessToken(
  userId: string,
  deps: TokenRefreshDeps
): Promise<string> {
  const key = `${userId}:spotify`;
  const existing = inflightRefreshes.get(key);
  if (existing) return existing;

  const task = (async () => {
    const getAccount = deps.getAccount ?? ((uid) => getInternalConnectedAccountForUser(uid, 'spotify'));
    const saveTokens =
      deps.saveTokens ?? ((inp) => updateConnectedAccountTokens({ ...inp, provider: 'spotify' }));
    const disconnect =
      deps.disconnect ??
      (async (uid) => {
        await disconnectConnectedMusicAccount(uid, 'spotify');
      });
    const fetchImpl = deps.fetchImpl ?? fetch;
    const nowMs = deps.nowMs ?? Date.now();

    const account = await getAccount(userId);
    if (!account) {
      throw new SpotifyReconnectRequiredError('No Spotify account connected for this user.');
    }

    const expiresMs = account.tokenExpiresAt ? new Date(account.tokenExpiresAt).getTime() : 0;
    if (expiresMs > nowMs + 60_000) {
      return decryptSecret(account.accessTokenEncrypted, deps.encryptionKey);
    }

    if (!account.refreshTokenEncrypted) {
      throw new SpotifyReconnectRequiredError('Spotify refresh token missing. Reconnect Spotify.');
    }

    const refreshToken = decryptSecret(account.refreshTokenEncrypted, deps.encryptionKey);
    const creds = Buffer.from(`${deps.config.clientId}:${deps.config.clientSecret}`).toString('base64');
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });

    const res = await fetchImpl('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${creds}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      signal: AbortSignal.timeout(8_000),
    });

    if (res.status === 400 || res.status === 401) {
      // Revoked or invalidated grant: remove stale connection cleanly.
      await disconnect(userId).catch(() => undefined);
      throw new SpotifyReconnectRequiredError(
        'Spotify authorization was revoked or expired. Please reconnect Spotify.'
      );
    }
    if (!res.ok) {
      throw new Error(`Spotify token refresh failed with HTTP ${res.status}`);
    }

    const data = (await res.json()) as Partial<SpotifyTokenResponse>;
    if (!data.access_token) {
      throw new Error('Spotify token refresh response missing access_token.');
    }

    const newExpires = new Date(nowMs + (data.expires_in ?? 3600) * 1000);
    await saveTokens({
      userId,
      accessTokenEncrypted: encryptSecret(data.access_token, deps.encryptionKey),
      refreshTokenEncrypted: data.refresh_token
        ? encryptSecret(data.refresh_token, deps.encryptionKey)
        : undefined,
      tokenExpiresAt: newExpires,
      scopes: data.scope ? data.scope.split(/\s+/).filter(Boolean) : undefined,
    });

    return data.access_token;
  })();

  inflightRefreshes.set(key, task);
  try {
    return await task;
  } finally {
    inflightRefreshes.delete(key);
  }
}

export async function createUserSpotifyPlaylist(opts: {
  accessToken: string;
  name: string;
  description: string;
  trackUris: string[];
  isPublic: boolean;
  fetchImpl?: typeof fetch;
}): Promise<{ id: string; externalUrl: string; trackCount: number }> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  if (opts.trackUris.length === 0) {
    throw new Error('Cannot create an empty Spotify playlist.');
  }

  const createRes = await fetchImpl('https://api.spotify.com/v1/me/playlists', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${opts.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: opts.name.slice(0, 100),
      description: opts.description.slice(0, 300),
      public: opts.isPublic,
    }),
    signal: AbortSignal.timeout(8_000),
  });

  if (!createRes.ok) {
    throw new Error(`Spotify playlist creation failed with HTTP ${createRes.status}`);
  }

  const created = (await createRes.json()) as {
    id?: string;
    external_urls?: { spotify?: string };
  };
  const externalUrl = created.external_urls?.spotify;
  if (!created.id || !externalUrl || !externalUrl.startsWith('https://open.spotify.com/')) {
    throw new Error('Spotify did not confirm a valid playlist ID and URL.');
  }

  const uris = opts.trackUris.slice(0, 100);
  const itemsRes = await fetchImpl(
    `https://api.spotify.com/v1/playlists/${encodeURIComponent(created.id)}/items`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opts.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ uris }),
      signal: AbortSignal.timeout(8_000),
    }
  );
  if (!itemsRes.ok) {
    throw new Error(`Spotify playlist item insertion failed with HTTP ${itemsRes.status}`);
  }

  return { id: created.id, externalUrl, trackCount: uris.length };
}
