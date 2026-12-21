import { NextResponse } from 'next/server';
import { getVerifiedUser } from '@/lib/auth/server';
import { getClientKey, SlidingWindowRateLimiter } from '@/lib/privacy/rate-limit';
import { generateOAuthState } from '@/lib/security/crypto';
import {
  buildSpotifyAuthorizeUrl,
  loadSpotifyOAuthConfig,
  SPOTIFY_STATE_COOKIE,
} from '@/lib/spotify/user-oauth';

const rateLimiter = new SlidingWindowRateLimiter(12, 60_000);

export async function GET(request: Request) {
  const user = await getVerifiedUser();
  if (!user) {
    return NextResponse.redirect(new URL('/auth/sign-in?redirectTo=/account', request.url));
  }

  const limit = rateLimiter.check(`spotify-connect:${user.id}:${getClientKey(request)}`);
  if (!limit.allowed) {
    return NextResponse.redirect(new URL('/account?spotify=rate_limited', request.url));
  }

  let config;
  try {
    config = loadSpotifyOAuthConfig();
  } catch {
    return NextResponse.redirect(new URL('/account?spotify=misconfigured', request.url));
  }
  if (!config) {
    return NextResponse.redirect(new URL('/account?spotify=not_configured', request.url));
  }

  const state = generateOAuthState();
  const authorizeUrl = buildSpotifyAuthorizeUrl({
    clientId: config.clientId,
    redirectUri: config.redirectUri,
    state,
  });

  const response = NextResponse.redirect(authorizeUrl);
  response.headers.set('Cache-Control', 'no-store');
  response.cookies.set(SPOTIFY_STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/spotify/callback',
    maxAge: 600,
  });
  return response;
}
