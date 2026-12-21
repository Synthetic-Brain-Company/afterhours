import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getVerifiedUser } from '@/lib/auth/server';
import { getClientKey, SlidingWindowRateLimiter } from '@/lib/privacy/rate-limit';
import {
  createUserSpotifyPlaylist,
  getValidUserSpotifyAccessToken,
  loadSpotifyOAuthConfig,
  SpotifyReconnectRequiredError,
} from '@/lib/spotify/user-oauth';

const rateLimiter = new SlidingWindowRateLimiter(10, 60_000);

const CreatePlaylistSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(300).default(''),
  isPublic: z.boolean().default(false),
  tracks: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(160),
        artist: z.string().trim().min(1).max(160),
      })
    )
    .min(1)
    .max(50),
});

async function searchTrackUriWithToken(
  accessToken: string,
  title: string,
  artist: string
): Promise<string | null> {
  const params = new URLSearchParams({
    q: `track:${title} artist:${artist}`,
    type: 'track',
    limit: '3',
  });
  const res = await fetch(`https://api.spotify.com/v1/search?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { tracks?: { items?: Array<{ uri?: string }> } };
  const uri = data.tracks?.items?.[0]?.uri;
  return typeof uri === 'string' && uri.startsWith('spotify:track:') ? uri : null;
}

export async function POST(request: Request) {
  const user = await getVerifiedUser();
  if (!user) {
    return NextResponse.json(
      { error: 'Sign in and connect Spotify to save playlists.', code: 'UNAUTHORIZED' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const limit = rateLimiter.check(`spotify-playlist:${user.id}:${getClientKey(request)}`);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many playlist requests. Wait briefly.', code: 'RATE_LIMITED' },
      { status: 429, headers: { 'Cache-Control': 'no-store' } }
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

  const parsed = CreatePlaylistSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid playlist request.', code: 'VALIDATION_ERROR' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const config = loadSpotifyOAuthConfig();
  if (!config) {
    return NextResponse.json(
      { error: 'Spotify OAuth is not configured on this server.', code: 'NOT_CONFIGURED' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const accessToken = await getValidUserSpotifyAccessToken(user.id, { config });
    const uris: string[] = [];
    for (const track of parsed.data.tracks.slice(0, 25)) {
      const uri = await searchTrackUriWithToken(accessToken, track.title, track.artist);
      if (uri) uris.push(uri);
    }

    if (uris.length === 0) {
      return NextResponse.json(
        { error: 'Could not match any recommended tracks on Spotify.', code: 'NO_TRACK_MATCHES' },
        { status: 422, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const created = await createUserSpotifyPlaylist({
      accessToken,
      name: parsed.data.name,
      description: parsed.data.description,
      trackUris: uris,
      isPublic: parsed.data.isPublic,
    });

    return NextResponse.json(
      {
        status: 'created',
        playlistId: created.id,
        playlistUrl: created.externalUrl,
        trackCount: created.trackCount,
        isPublic: parsed.data.isPublic,
      },
      { status: 201, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    if (err instanceof SpotifyReconnectRequiredError) {
      return NextResponse.json(
        { error: err.message, code: 'RECONNECT_REQUIRED' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      { error: 'Spotify playlist creation failed. Try again later.', code: 'SPOTIFY_ERROR' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
