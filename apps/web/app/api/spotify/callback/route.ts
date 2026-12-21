import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getVerifiedUser } from '@/lib/auth/server';
import { constantTimeEqual, encryptSecret } from '@/lib/security/crypto';
import {
  AccountAlreadyLinkedError,
  upsertConnectedMusicAccount,
} from '@/lib/spotify/accounts-repo';
import {
  exchangeSpotifyCode,
  fetchSpotifyProfile,
  loadSpotifyOAuthConfig,
  SPOTIFY_STATE_COOKIE,
} from '@/lib/spotify/user-oauth';

function redirectAccount(request: Request, status: string): NextResponse {
  const res = NextResponse.redirect(new URL(`/account?spotify=${status}`, request.url));
  res.headers.set('Cache-Control', 'no-store');
  res.cookies.delete({ name: SPOTIFY_STATE_COOKIE, path: '/api/spotify/callback' });
  return res;
}

export async function GET(request: Request) {
  const user = await getVerifiedUser();
  if (!user) {
    return NextResponse.redirect(new URL('/auth/sign-in?redirectTo=/account', request.url));
  }

  const url = new URL(request.url);
  const errorParam = url.searchParams.get('error');
  if (errorParam === 'access_denied') {
    return redirectAccount(request, 'cancelled');
  }
  if (errorParam) {
    return redirectAccount(request, 'oauth_error');
  }

  const code = url.searchParams.get('code')?.trim();
  const state = url.searchParams.get('state')?.trim();
  const cookieStore = await cookies();
  const expectedState = cookieStore.get(SPOTIFY_STATE_COOKIE)?.value;

  if (!code || !state || !expectedState || !constantTimeEqual(state, expectedState)) {
    return redirectAccount(request, 'invalid_state');
  }

  let config;
  try {
    config = loadSpotifyOAuthConfig();
  } catch {
    return redirectAccount(request, 'misconfigured');
  }
  if (!config) {
    return redirectAccount(request, 'not_configured');
  }

  try {
    const tokens = await exchangeSpotifyCode({ code, config });
    const profile = await fetchSpotifyProfile({ accessToken: tokens.access_token });
    const expiresAt = new Date(Date.now() + tokens.expires_in * 1000);
    const scopes = tokens.scope ? tokens.scope.split(/\s+/).filter(Boolean) : [];

    await upsertConnectedMusicAccount({
      userId: user.id,
      provider: 'spotify',
      providerUserId: profile.id,
      providerDisplayName: profile.displayName,
      providerEmail: profile.email,
      accessTokenEncrypted: encryptSecret(tokens.access_token),
      refreshTokenEncrypted: tokens.refresh_token ? encryptSecret(tokens.refresh_token) : null,
      tokenExpiresAt: expiresAt,
      scopes,
    });

    return redirectAccount(request, 'connected');
  } catch (err) {
    if (err instanceof AccountAlreadyLinkedError) {
      return redirectAccount(request, 'already_linked');
    }
    return redirectAccount(request, 'exchange_failed');
  }
}
