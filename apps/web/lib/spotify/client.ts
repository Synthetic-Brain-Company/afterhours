import { getSpotifyAccessToken, type SpotifyAuthConfig } from './auth';

export interface SpotifyTrackMatch {
  id: string;
  uri: string;
  title: string;
  artist: string;
  externalUrl: string;
}

export interface SpotifyPlaylistResult {
  id: string;
  externalUrl: string;
  trackCount: number;
}

function isValidSpotifyUrl(url: unknown): url is string {
  return typeof url === 'string' && url.startsWith('https://open.spotify.com/');
}

export class SpotifyClient {
  private readonly config: SpotifyAuthConfig;
  private readonly fetchImpl: typeof fetch;

  constructor(config: SpotifyAuthConfig, fetchImpl: typeof fetch = fetch) {
    this.config = config;
    this.fetchImpl = fetchImpl;
  }

  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    const token = await getSpotifyAccessToken(this.config, this.fetchImpl);
    return this.fetchImpl(`https://api.spotify.com/v1${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(8_000),
    });
  }

  /**
   * Uses GET /v1/search with limit capped to 10 (Spotify Dev Mode maximum as of Feb 2026).
   */
  async searchTrack(title: string, artist?: string | null, limit = 5): Promise<SpotifyTrackMatch[]> {
    const clampedLimit = Math.min(Math.max(limit, 1), 10);
    const query = artist ? `track:${title} artist:${artist}` : title;
    const params = new URLSearchParams({
      q: query,
      type: 'track',
      limit: String(clampedLimit),
    });

    const response = await this.request(`/search?${params.toString()}`, { method: 'GET' });
    if (!response.ok) {
      throw new Error(`Spotify search failed with HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      tracks?: {
        items?: Array<{
          id?: string;
          uri?: string;
          name?: string;
          artists?: Array<{ name?: string }>;
          external_urls?: { spotify?: string };
        }>;
      };
    };

    const out: SpotifyTrackMatch[] = [];
    for (const item of data.tracks?.items ?? []) {
      const url = item.external_urls?.spotify;
      if (!item.id || !item.uri || !item.name || !isValidSpotifyUrl(url)) continue;
      out.push({
        id: item.id,
        uri: item.uri,
        title: item.name,
        artist: item.artists?.[0]?.name ?? 'Unknown artist',
        externalUrl: url,
      });
    }
    return out;
  }

  /**
   * Uses POST /v1/me/playlists (replaces removed POST /v1/users/{id}/playlists)
   * and POST /v1/playlists/{playlist_id}/items (Feb 2026 playlist-items endpoint).
   */
  async createPlaylistWithTracks(opts: {
    name: string;
    description: string;
    trackUris: string[];
    isPublic?: boolean;
  }): Promise<SpotifyPlaylistResult> {
    if (opts.trackUris.length === 0) {
      throw new Error('Cannot create an empty Spotify playlist.');
    }

    const createRes = await this.request('/me/playlists', {
      method: 'POST',
      body: JSON.stringify({
        name: opts.name.slice(0, 100),
        description: opts.description.slice(0, 300),
        public: opts.isPublic ?? false,
      }),
    });

    if (!createRes.ok) {
      throw new Error(`Spotify playlist creation failed with HTTP ${createRes.status}`);
    }

    const playlist = (await createRes.json()) as {
      id?: string;
      external_urls?: { spotify?: string };
    };

    const externalUrl = playlist.external_urls?.spotify;
    if (!playlist.id || !isValidSpotifyUrl(externalUrl)) {
      throw new Error('Spotify did not confirm a valid playlist ID and URL.');
    }

    const itemsRes = await this.request(`/playlists/${encodeURIComponent(playlist.id)}/items`, {
      method: 'POST',
      body: JSON.stringify({ uris: opts.trackUris.slice(0, 100) }),
    });

    if (!itemsRes.ok) {
      throw new Error(`Spotify playlist item insertion failed with HTTP ${itemsRes.status}`);
    }

    return {
      id: playlist.id,
      externalUrl,
      trackCount: Math.min(opts.trackUris.length, 100),
    };
  }
}
