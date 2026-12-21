import { loadSpotifyConfig, type SpotifyAuthConfig } from './auth';
import { SpotifyClient } from './client';

export interface SpotifyDeliveryResult {
  status: 'created' | 'unavailable_no_premium' | 'unavailable_api_error';
  playlistUrl: string | null;
  message: string;
}

export function buildSpotifySearchUrl(title: string, artist: string): string {
  return `https://open.spotify.com/search/${encodeURIComponent(`${title} ${artist}`)}`;
}

/**
 * Attempts playlist creation on the single app-controlled Spotify account when configured.
 * Always falls back honestly to verified search links without inventing track or playlist URLs.
 */
export async function deliverSpotifyPlaylistOrFallback(opts: {
  playlistName: string;
  description: string;
  tracks: Array<{ title: string; artist: string }>;
  config?: SpotifyAuthConfig | null;
  fetchImpl?: typeof fetch;
}): Promise<SpotifyDeliveryResult> {
  const config = opts.config === undefined ? loadSpotifyConfig() : opts.config;

  if (!config) {
    return {
      status: 'unavailable_no_premium',
      playlistUrl: null,
      message:
        'Automatic Spotify playlist creation requires an active Spotify Premium developer account (not configured in this build). Each row provides a Spotify search link instead.',
    };
  }

  try {
    const client = new SpotifyClient(config, opts.fetchImpl);
    const uris: string[] = [];

    for (const track of opts.tracks.slice(0, 20)) {
      const matches = await client.searchTrack(track.title, track.artist, 3);
      if (matches[0]) uris.push(matches[0].uri);
    }

    if (uris.length === 0) {
      return {
        status: 'unavailable_api_error',
        playlistUrl: null,
        message:
          'Spotify search did not return matching track URIs. Individual search links are provided below.',
      };
    }

    const created = await client.createPlaylistWithTracks({
      name: opts.playlistName,
      description: opts.description,
      trackUris: uris,
      isPublic: false,
    });

    return {
      status: 'created',
      playlistUrl: created.externalUrl,
      message: `Created Spotify playlist with ${created.trackCount} tracks.`,
    };
  } catch {
    return {
      status: 'unavailable_api_error',
      playlistUrl: null,
      message:
        'Automatic Spotify playlist creation is temporarily unavailable from the Spotify API. Individual search links are provided below.',
    };
  }
}
