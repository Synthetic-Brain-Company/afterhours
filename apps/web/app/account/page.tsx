import { redirect } from 'next/navigation';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { AccountClient } from '@/components/account-client';
import { getLoginMethodLabel, getVerifiedUser } from '@/lib/auth/server';
import { listConnectedAccountsForUser } from '@/lib/spotify/accounts-repo';
import { loadSpotifyOAuthConfig } from '@/lib/spotify/user-oauth';

export const dynamic = 'force-dynamic';

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ spotify?: string }>;
}) {
  const user = await getVerifiedUser();
  if (!user) {
    redirect('/auth/sign-in?redirectTo=/account');
  }

  const sp = await searchParams;
  const loginMethod = await getLoginMethodLabel(user.id);

  let spotifyOAuthConfigured = false;
  try {
    spotifyOAuthConfigured = Boolean(loadSpotifyOAuthConfig());
  } catch {
    spotifyOAuthConfigured = false;
  }

  const accounts = await listConnectedAccountsForUser(user.id);
  const spotify = accounts.find((a) => a.provider === 'spotify') ?? null;

  return (
    <>
      <SiteHeader active="account" />
      <main className="py-12 sm:py-16">
        <div className="ah-wrap">
          <AccountClient
            user={user}
            loginMethod={loginMethod}
            spotifyOAuthConfigured={spotifyOAuthConfigured}
            initialSpotify={
              spotify
                ? {
                    providerDisplayName: spotify.providerDisplayName,
                    providerEmail: spotify.providerEmail,
                    scopes: spotify.scopes,
                    connectedAt: spotify.connectedAt,
                    tokenExpiresAt: spotify.tokenExpiresAt,
                  }
                : null
            }
            spotifyBanner={sp.spotify ?? null}
          />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
