import { NextResponse } from 'next/server';
import { getVerifiedUser } from '@/lib/auth/server';
import { getClientKey, SlidingWindowRateLimiter } from '@/lib/privacy/rate-limit';
import { disconnectConnectedMusicAccount } from '@/lib/spotify/accounts-repo';

const rateLimiter = new SlidingWindowRateLimiter(12, 60_000);

export async function DELETE(request: Request) {
  const user = await getVerifiedUser();
  if (!user) {
    return NextResponse.json(
      { error: 'Unauthorized', code: 'UNAUTHORIZED' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const limit = rateLimiter.check(`spotify-disconnect:${user.id}:${getClientKey(request)}`);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests.', code: 'RATE_LIMITED' },
      { status: 429, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const disconnected = await disconnectConnectedMusicAccount(user.id, 'spotify');
  return NextResponse.json(
    { disconnected },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
