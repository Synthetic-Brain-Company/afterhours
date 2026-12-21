import { NextResponse } from 'next/server';
import { getVerifiedUser } from '@/lib/auth/server';
import { listConnectedAccountsForUser } from '@/lib/spotify/accounts-repo';
import { loadSpotifyOAuthConfig } from '@/lib/spotify/user-oauth';

export async function GET() {
  const user = await getVerifiedUser();
  if (!user) {
    return NextResponse.json(
      { error: 'Unauthorized', code: 'UNAUTHORIZED' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let spotifyOAuthConfigured = false;
  try {
    spotifyOAuthConfigured = Boolean(loadSpotifyOAuthConfig());
  } catch {
    spotifyOAuthConfigured = false;
  }

  const accounts = await listConnectedAccountsForUser(user.id);
  const spotify = accounts.find((a) => a.provider === 'spotify') ?? null;

  return NextResponse.json(
    {
      spotifyOAuthConfigured,
      connected: Boolean(spotify),
      account: spotify
        ? {
            provider: spotify.provider,
            providerDisplayName: spotify.providerDisplayName,
            providerEmail: spotify.providerEmail,
            scopes: spotify.scopes,
            connectedAt: spotify.connectedAt,
            tokenExpiresAt: spotify.tokenExpiresAt,
          }
        : null,
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
