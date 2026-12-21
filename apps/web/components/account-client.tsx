'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ExternalLink, Loader2, LogOut, Music2, ShieldCheck, Unlink } from 'lucide-react';
import { authClient } from '@/lib/auth/client';

interface AccountUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
}

interface ConnectedSpotifyView {
  providerDisplayName: string | null;
  providerEmail: string | null;
  scopes: string[];
  connectedAt: string;
  tokenExpiresAt: string | null;
}

const SPOTIFY_STATUS_MESSAGES: Record<string, { text: string; tone: 'ok' | 'warn' | 'err' }> = {
  connected: { text: 'Spotify account connected.', tone: 'ok' },
  cancelled: { text: 'Spotify authorization was cancelled. Nothing was linked.', tone: 'warn' },
  invalid_state: { text: 'OAuth state check failed. Start Connect Spotify again.', tone: 'err' },
  already_linked: {
    text: 'This Spotify account is already connected to a different Afterhours user.',
    tone: 'err',
  },
  not_configured: {
    text: 'Spotify OAuth credentials are not configured on the server yet.',
    tone: 'warn',
  },
  misconfigured: {
    text: 'Spotify redirect URI configuration is invalid on the server.',
    tone: 'err',
  },
  rate_limited: { text: 'Too many Spotify connect attempts. Wait a minute.', tone: 'warn' },
  exchange_failed: { text: 'Could not complete token exchange with Spotify.', tone: 'err' },
  oauth_error: { text: 'Spotify returned an authorization error.', tone: 'err' },
};

export function AccountClient({
  user,
  loginMethod,
  spotifyOAuthConfigured,
  initialSpotify,
  spotifyBanner,
}: {
  user: AccountUser;
  loginMethod: string;
  spotifyOAuthConfigured: boolean;
  initialSpotify: ConnectedSpotifyView | null;
  spotifyBanner: string | null;
}) {
  const router = useRouter();
  const [spotify, setSpotify] = useState<ConnectedSpotifyView | null>(initialSpotify);
  const [signingOut, setSigningOut] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const banner = spotifyBanner ? SPOTIFY_STATUS_MESSAGES[spotifyBanner] : null;

  const handleSignOut = async () => {
    setError(null);
    setSigningOut(true);
    try {
      await authClient.signOut();
      router.replace('/');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-out failed.');
      setSigningOut(false);
    }
  };

  const handleDisconnectSpotify = async () => {
    setError(null);
    setDisconnecting(true);
    try {
      const res = await fetch('/api/spotify/disconnect', { method: 'DELETE' });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error ?? 'Could not disconnect Spotify.');
      } else {
        setSpotify(null);
        router.refresh();
      }
    } catch {
      setError('Network error while disconnecting Spotify.');
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b pb-6" style={{ borderColor: 'var(--line)' }}>
        <div>
          <h1 className="ah-serif text-[clamp(2.2rem,4.6vw,3.4rem)] leading-[1.02] tracking-[-0.025em]">
            Account
          </h1>
          <p className="mt-2 text-[15px]" style={{ color: 'var(--muted)' }}>
            Manage your Afterhours sign-in separately from connected music services.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className="inline-flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-[13.5px] font-medium transition-colors hover:border-[#7fb896]/60"
          style={{
            borderColor: 'var(--line-strong)',
            backgroundColor: 'rgba(238, 240, 236, 0.04)',
            color: 'var(--ink)',
          }}
        >
          {signingOut ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
          Sign out
        </button>
      </header>

      {error ? (
        <p role="alert" className="rounded-xl border px-4 py-3 text-[13.5px]" style={{ borderColor: 'rgba(242,139,130,0.4)', color: '#f28b82' }}>
          {error}
        </p>
      ) : null}

      {banner ? (
        <p
          role="status"
          className="rounded-xl border px-4 py-3 text-[13.5px]"
          style={{
            borderColor:
              banner.tone === 'ok'
                ? 'rgba(127, 184, 150, 0.45)'
                : banner.tone === 'err'
                ? 'rgba(242, 139, 130, 0.45)'
                : 'var(--line-strong)',
            color:
              banner.tone === 'ok'
                ? 'var(--accent)'
                : banner.tone === 'err'
                ? '#f28b82'
                : 'var(--ink-soft)',
          }}
        >
          {banner.text}
        </p>
      ) : null}

      <section className="grid gap-6 lg:grid-cols-12">
        <div
          className="flex flex-col gap-4 rounded-2xl border p-6 lg:col-span-5"
          style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}
        >
          <div className="flex items-center gap-2 text-[15px] font-medium">
            <ShieldCheck className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            Application account
          </div>

          <dl className="divide-y border-t text-[14px]" style={{ borderColor: 'var(--line)' }}>
            <div className="flex items-center justify-between gap-3 py-3" style={{ borderColor: 'var(--line)' }}>
              <dt style={{ color: 'var(--muted)' }}>Name</dt>
              <dd className="font-medium">{user.name}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-3" style={{ borderColor: 'var(--line)' }}>
              <dt style={{ color: 'var(--muted)' }}>Email</dt>
              <dd className="truncate font-medium">{user.email}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-3" style={{ borderColor: 'var(--line)' }}>
              <dt style={{ color: 'var(--muted)' }}>Verification</dt>
              <dd>
                {user.emailVerified ? (
                  <span className="inline-flex items-center gap-1 text-[13px]" style={{ color: 'var(--accent)' }}>
                    <Check className="h-3.5 w-3.5" />
                    Verified
                  </span>
                ) : (
                  <Link
                    href={`/auth/verify-email?email=${encodeURIComponent(user.email)}`}
                    className="text-[13px] font-medium no-underline hover:underline"
                    style={{ color: 'var(--accent)' }}
                  >
                    Verify now
                  </Link>
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-3" style={{ borderColor: 'var(--line)' }}>
              <dt style={{ color: 'var(--muted)' }}>Login method</dt>
              <dd className="ah-mono text-[12px]" style={{ color: 'var(--ink-soft)' }}>
                {loginMethod}
              </dd>
            </div>
          </dl>
        </div>

        <div
          className="flex flex-col gap-4 rounded-2xl border p-6 lg:col-span-7"
          style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}
        >
          <div className="flex items-center gap-2 text-[15px] font-medium">
            <Music2 className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            Connected music services
          </div>
          <p className="text-[13.5px] leading-[1.5]" style={{ color: 'var(--muted)' }}>
            Music connections grant playlist creation only. They never replace your Afterhours login.
            Tokens are encrypted server-side and never sent to the browser.
          </p>

          <div className="divide-y border-y" style={{ borderColor: 'var(--line)' }}>
            {/* Spotify */}
            <div className="flex flex-wrap items-center justify-between gap-4 py-4" style={{ borderColor: 'var(--line)' }}>
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <span className="text-[15.5px] font-medium">Spotify</span>
                  <span
                    className="ah-mono text-[11.5px]"
                    style={{ color: spotify ? 'var(--accent)' : 'var(--muted)' }}
                  >
                    {spotify ? 'Connected' : spotifyOAuthConfigured ? 'Not connected' : 'Setup required'}
                  </span>
                </div>
                {spotify ? (
                  <p className="text-[13px]" style={{ color: 'var(--muted)' }}>
                    {spotify.providerDisplayName || spotify.providerEmail || 'Spotify user'}
                    {spotify.providerEmail ? ` · ${spotify.providerEmail}` : ''}
                  </p>
                ) : (
                  <p className="text-[13px]" style={{ color: 'var(--muted)' }}>
                    Scopes: read email, create private and public playlists.
                  </p>
                )}
              </div>

              {spotify ? (
                <button
                  type="button"
                  onClick={handleDisconnectSpotify}
                  disabled={disconnecting}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-4 py-2 text-[13px] font-medium transition-colors hover:border-[#f28b82]/60 hover:text-[#f28b82]"
                  style={{ borderColor: 'var(--line-strong)', color: 'var(--ink-soft)' }}
                >
                  {disconnecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unlink className="h-3.5 w-3.5" />}
                  Disconnect Spotify
                </button>
              ) : spotifyOAuthConfigured ? (
                <a href="/api/spotify/connect" className="ah-btn-primary no-underline">
                  Connect Spotify
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : (
                <span className="ah-mono text-[12px]" style={{ color: 'var(--muted)' }}>
                  Add Spotify OAuth env vars
                </span>
              )}
            </div>

            {/* Apple Music (future) */}
            <div className="flex flex-wrap items-center justify-between gap-4 py-4" style={{ borderColor: 'var(--line)' }}>
              <div>
                <p className="text-[15.5px] font-medium" style={{ color: 'var(--ink-soft)' }}>Apple Music</p>
                <p className="text-[13px]" style={{ color: 'var(--muted)' }}>Future integration.</p>
              </div>
              <span className="ah-mono text-[12px]" style={{ color: 'var(--muted)' }}>
                Planned
              </span>
            </div>

            {/* YouTube Music (future) */}
            <div className="flex flex-wrap items-center justify-between gap-4 py-4" style={{ borderColor: 'var(--line)' }}>
              <div>
                <p className="text-[15.5px] font-medium" style={{ color: 'var(--ink-soft)' }}>YouTube Music</p>
                <p className="text-[13px]" style={{ color: 'var(--muted)' }}>Future integration.</p>
              </div>
              <span className="ah-mono text-[12px]" style={{ color: 'var(--muted)' }}>
                Planned
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
