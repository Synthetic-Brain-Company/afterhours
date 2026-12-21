'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ExternalLink, Loader2, LogOut, Unlink } from 'lucide-react';
import { authClient } from '@/lib/auth/client';
import { buildDefaultAvatarSeed, generateSeededAvatar } from '@/lib/avatar';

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

  const avatar = useMemo(() => {
    const seed = buildDefaultAvatarSeed(user.name, user.id);
    return generateSeededAvatar({ seed, size: 168 });
  }, [user.name, user.id]);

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
    <div className="flex flex-col gap-12">
      {/* Editorial account header */}
      <header
        className="flex flex-wrap items-center justify-between gap-6 border-b pb-8"
        style={{ borderColor: 'var(--line)' }}
      >
        <div className="flex items-center gap-5 min-w-0">
          <div className="ah-account-sleeve group relative h-[72px] w-[72px] shrink-0 sm:h-[84px] sm:w-[84px]">
            <div
              className="ah-account-disc absolute inset-y-[5px] right-0 h-[calc(100%-10px)] w-[calc(100%-10px)] rounded-full border"
              aria-hidden="true"
              style={{
                background:
                  'radial-gradient(circle, #7fb896 0 12%, #1a241e 13% 26%, #0d100e 27% 58%, #1a201b 59% 62%, #0d100e 63% 100%)',
                borderColor: 'rgba(238, 240, 236, 0.24)',
              }}
            />
            <div
              className="relative z-10 h-full w-full overflow-hidden rounded-xl border"
              style={{
                borderColor: 'var(--line-strong)',
                backgroundColor: '#101513',
                boxShadow: '0 12px 28px rgba(0, 0, 0, 0.5)',
              }}
            >
              <img
                src={avatar.dataUri}
                alt={`${user.name} avatar`}
                className="h-full w-full object-cover"
              />
            </div>
          </div>

          <div className="min-w-0 pl-2">
            <h1 className="ah-serif truncate text-[clamp(2.2rem,4.6vw,3.4rem)] leading-[1.0] tracking-[-0.025em]">
              {user.name}
            </h1>
            <p className="mt-1.5 truncate text-[14.5px]" style={{ color: 'var(--muted)' }}>
              {user.email}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className="ah-btn-secondary"
        >
          {signingOut ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
          Sign out
        </button>
      </header>

      {error ? (
        <p
          role="alert"
          className="rounded-xl border px-4 py-3 text-[13.5px]"
          style={{ borderColor: 'rgba(242,139,130,0.4)', color: '#f28b82' }}
        >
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

      {/* Open two-column specification ledger */}
      <section className="grid gap-12 lg:grid-cols-12 lg:items-start">
        <div className="flex flex-col gap-5 lg:col-span-5">
          <div>
            <h2 className="ah-serif text-[1.75rem] leading-[1.1] tracking-[-0.02em]">
              Application account
            </h2>
            <p className="mt-1.5 text-[14px] leading-[1.55]" style={{ color: 'var(--muted)' }}>
              Discovery runs without an account. Sign in only to save playlists to Spotify.
            </p>
          </div>

          <dl className="divide-y border-y text-[14.5px]" style={{ borderColor: 'var(--line)' }}>
            <div className="flex items-center justify-between gap-4 py-4" style={{ borderColor: 'var(--line)' }}>
              <dt style={{ color: 'var(--muted)' }}>Name</dt>
              <dd className="font-medium">{user.name}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-4" style={{ borderColor: 'var(--line)' }}>
              <dt style={{ color: 'var(--muted)' }}>Email</dt>
              <dd className="truncate font-medium">{user.email}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-4" style={{ borderColor: 'var(--line)' }}>
              <dt style={{ color: 'var(--muted)' }}>Verification</dt>
              <dd>
                {user.emailVerified ? (
                  <span className="inline-flex items-center gap-1.5 text-[13.5px]" style={{ color: 'var(--accent)' }}>
                    <Check className="h-3.5 w-3.5" />
                    Verified
                  </span>
                ) : (
                  <Link
                    href={`/auth/verify-email?email=${encodeURIComponent(user.email)}`}
                    className="text-[13.5px] font-medium no-underline hover:underline"
                    style={{ color: 'var(--accent)' }}
                  >
                    Verify email
                  </Link>
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-4" style={{ borderColor: 'var(--line)' }}>
              <dt style={{ color: 'var(--muted)' }}>Sign-in method</dt>
              <dd style={{ color: 'var(--ink-soft)' }}>{loginMethod}</dd>
            </div>
          </dl>
        </div>

        <div className="flex flex-col gap-5 lg:col-span-7">
          <div>
            <h2 className="ah-serif text-[1.75rem] leading-[1.1] tracking-[-0.02em]">
              Music connections
            </h2>
            <p className="mt-1.5 text-[14px] leading-[1.55]" style={{ color: 'var(--muted)' }}>
              Connected streaming accounts grant playlist saving only. Server tokens remain encrypted.
            </p>
          </div>

          <div className="divide-y border-y" style={{ borderColor: 'var(--line)' }}>
            {/* Spotify */}
            <div className="flex flex-wrap items-center justify-between gap-4 py-5" style={{ borderColor: 'var(--line)' }}>
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2.5">
                  <span
                    className="inline-block h-2 w-2 rounded-full"
                    aria-hidden="true"
                    style={{
                      backgroundColor: spotify ? 'var(--accent)' : 'var(--muted)',
                    }}
                  />
                  <span className="text-[16px] font-medium">Spotify</span>
                  <span
                    className="text-[13px]"
                    style={{ color: spotify ? 'var(--accent)' : 'var(--muted)' }}
                  >
                    {spotify ? 'Connected' : spotifyOAuthConfigured ? 'Not connected' : 'Setup required'}
                  </span>
                </div>
                <p className="pl-4.5 text-[13.5px]" style={{ color: 'var(--muted)' }}>
                  {spotify
                    ? `${spotify.providerDisplayName || spotify.providerEmail || 'Spotify user'}${
                        spotify.providerEmail ? ` · ${spotify.providerEmail}` : ''
                      }`
                    : 'Saves private and public listening sequences directly to your library.'}
                </p>
              </div>

              {spotify ? (
                <button
                  type="button"
                  onClick={handleDisconnectSpotify}
                  disabled={disconnecting}
                  className="ah-btn-secondary hover:border-[#f28b82]/60 hover:text-[#f28b82]"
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
                <span className="text-[13px]" style={{ color: 'var(--muted)' }}>
                  Configuration required
                </span>
              )}
            </div>

            {/* Apple Music (planned) */}
            <div className="flex flex-wrap items-center justify-between gap-4 py-5" style={{ borderColor: 'var(--line)' }}>
              <div>
                <p className="text-[16px] font-medium" style={{ color: 'var(--ink-soft)' }}>Apple Music</p>
                <p className="mt-0.5 text-[13.5px]" style={{ color: 'var(--muted)' }}>Playlist export integration.</p>
              </div>
              <span className="text-[13px]" style={{ color: 'var(--muted)' }}>
                Planned
              </span>
            </div>

            {/* YouTube Music (planned) */}
            <div className="flex flex-wrap items-center justify-between gap-4 py-5" style={{ borderColor: 'var(--line)' }}>
              <div>
                <p className="text-[16px] font-medium" style={{ color: 'var(--ink-soft)' }}>YouTube Music</p>
                <p className="mt-0.5 text-[13.5px]" style={{ color: 'var(--muted)' }}>Playlist export integration.</p>
              </div>
              <span className="text-[13px]" style={{ color: 'var(--muted)' }}>
                Planned
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
