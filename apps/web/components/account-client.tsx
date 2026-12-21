'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Check,
  Dices,
  Download,
  ExternalLink,
  Loader2,
  LogOut,
  Music2,
  RotateCcw,
  ShieldCheck,
  Unlink,
} from 'lucide-react';
import { authClient } from '@/lib/auth/client';
import {
  AVATAR_STYLES,
  type AvatarStyleId,
  buildDefaultAvatarSeed,
  generateSeededAvatar,
  normalizeAvatarSeed,
  normalizeAvatarStyle,
  randomRemixSeed,
} from '@/lib/avatar';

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
  const defaultSeed = useMemo(
    () => buildDefaultAvatarSeed(user.name, user.id),
    [user.name, user.id]
  );
  const storageKey = useMemo(
    () => `afterhours:avatar-v1:${user.id.slice(0, 8)}`,
    [user.id]
  );

  const [avatarStyle, setAvatarStyle] = useState<AvatarStyleId>('rings');
  const [avatarSeed, setAvatarSeed] = useState<string>(defaultSeed);
  const [remixing, setRemixing] = useState(false);

  const [spotify, setSpotify] = useState<ConnectedSpotifyView | null>(initialSpotify);
  const [signingOut, setSigningOut] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Hydrate saved avatar preferences from local device storage without SSR mismatch.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { style?: unknown; seed?: unknown };
      setAvatarStyle(normalizeAvatarStyle(parsed.style));
      setAvatarSeed(normalizeAvatarSeed(parsed.seed, defaultSeed));
    } catch {
      // Ignore malformed storage entries.
    }
  }, [storageKey, defaultSeed]);

  const persistAvatar = (nextStyle: AvatarStyleId, nextSeed: string) => {
    try {
      window.localStorage.setItem(
        storageKey,
        JSON.stringify({ style: nextStyle, seed: nextSeed })
      );
    } catch {
      // Ignore storage quota or private-mode errors.
    }
  };

  const activeAvatar = useMemo(
    () => generateSeededAvatar({ style: avatarStyle, seed: avatarSeed, size: 240 }),
    [avatarStyle, avatarSeed]
  );

  const styleThumbnails = useMemo(() => {
    return AVATAR_STYLES.map((style) => ({
      ...style,
      preview: generateSeededAvatar({ style: style.id, seed: avatarSeed, size: 48 }),
    }));
  }, [avatarSeed]);

  const banner = spotifyBanner ? SPOTIFY_STATUS_MESSAGES[spotifyBanner] : null;

  const handleStyleSelect = (nextStyle: AvatarStyleId) => {
    setAvatarStyle(nextStyle);
    persistAvatar(nextStyle, avatarSeed);
  };

  const handleSeedInput = (value: string) => {
    setAvatarSeed(value);
    const trimmed = value.trim();
    if (trimmed.length > 0) {
      persistAvatar(avatarStyle, trimmed.slice(0, 64));
    }
  };

  const handleRemix = () => {
    const next = randomRemixSeed();
    setAvatarSeed(next);
    persistAvatar(avatarStyle, next);
    setRemixing(true);
    window.setTimeout(() => setRemixing(false), 380);
  };

  const handleResetSeed = () => {
    setAvatarStyle('rings');
    setAvatarSeed(defaultSeed);
    persistAvatar('rings', defaultSeed);
  };

  const handleDownloadSvg = () => {
    const slug = normalizeAvatarSeed(avatarSeed, defaultSeed)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'afterhours';
    const blob = new Blob([activeAvatar.svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slug}-${avatarStyle}.svg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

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

  const activeStyleMeta = AVATAR_STYLES.find((s) => s.id === avatarStyle) ?? AVATAR_STYLES[0];
  const isCustomSeed =
    avatarStyle !== 'rings' || normalizeAvatarSeed(avatarSeed, defaultSeed) !== defaultSeed;

  return (
    <div className="relative flex flex-col gap-9">
      {/* Subtle studio backlight */}
      <div
        className="pointer-events-none absolute left-1/2 -top-12 h-[300px] w-[min(640px,95vw)] -translate-x-1/2 rounded-full blur-[120px]"
        style={{ background: 'radial-gradient(circle, rgba(127, 184, 150, 0.12), transparent 72%)' }}
        aria-hidden="true"
      />

      {/* Editorial header */}
      <header
        className="relative z-10 flex flex-wrap items-end justify-between gap-5 border-b pb-6"
        style={{ borderColor: 'var(--line)' }}
      >
        <div className="flex items-center gap-4 min-w-0">
          <div
            className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border sm:h-16 sm:w-16"
            style={{
              borderColor: 'var(--line-strong)',
              backgroundColor: '#101513',
              boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
            }}
          >
            <img
              src={activeAvatar.dataUri}
              alt={`${user.name} avatar`}
              className="h-full w-full object-cover"
            />
          </div>

          <div className="min-w-0">
            <h1 className="ah-serif truncate text-[clamp(2.1rem,4.4vw,3.3rem)] leading-[1.0] tracking-[-0.025em]">
              {user.name}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px]" style={{ color: 'var(--muted)' }}>
              <span className="truncate">{user.email}</span>
              <span aria-hidden="true" style={{ color: 'var(--line-strong)' }}>/</span>
              <span className="ah-mono text-[11.5px]" style={{ color: 'var(--ink-soft)' }}>
                {activeAvatar.pressCode}
              </span>
            </div>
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
          className="relative z-10 rounded-xl border px-4 py-3 text-[13.5px]"
          style={{ borderColor: 'rgba(242,139,130,0.4)', color: '#f28b82' }}
        >
          {error}
        </p>
      ) : null}

      {banner ? (
        <p
          role="status"
          className="relative z-10 rounded-xl border px-4 py-3 text-[13.5px]"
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

      {/* Vinyl Pressing & Seeded Avatar Atelier */}
      <section
        aria-label="Listener artwork"
        className="ah-sleeve-card relative z-10 p-6 sm:p-8"
      >
        <div className="grid items-center gap-8 md:grid-cols-[248px_minmax(0,1fr)] md:gap-10">
          {/* Vinyl sleeve + peeking grooved LP */}
          <div className="flex justify-center pr-6 md:justify-start md:pr-0">
            <div
              className="ah-account-sleeve group relative h-[184px] w-[184px] sm:h-[212px] sm:w-[212px]"
              data-remixing={remixing ? 'true' : 'false'}
            >
              {/* Peeking vinyl disc */}
              <div
                className="ah-account-disc absolute inset-y-[10px] right-0 h-[calc(100%-20px)] w-[calc(100%-20px)] rounded-full border"
                aria-hidden="true"
                style={{
                  background:
                    'radial-gradient(circle, #7fb896 0 11%, #1a241e 12% 24%, #0d100e 25% 42%, #191e1a 43% 45%, #0d100e 46% 62%, #1a201b 63% 65%, #0d100e 66% 100%)',
                  borderColor: 'rgba(238, 240, 236, 0.28)',
                  boxShadow:
                    'inset 0 0 0 12px rgba(238, 240, 236, 0.045), 0 16px 34px rgba(0,0,0,0.68)',
                }}
              />

              {/* Square collector's sleeve holding seeded SVG */}
              <div
                className="relative z-10 h-full w-full overflow-hidden rounded-xl border transition-transform duration-300 group-hover:-translate-y-0.5"
                style={{
                  borderColor: 'rgba(238, 240, 236, 0.22)',
                  backgroundColor: '#101513',
                  boxShadow: '0 20px 44px rgba(0, 0, 0, 0.65)',
                }}
              >
                <img
                  src={activeAvatar.dataUri}
                  alt={`Seeded ${activeStyleMeta.label} avatar`}
                  className="h-full w-full object-cover"
                />
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    boxShadow: 'inset 0 1px 0 rgba(238, 240, 236, 0.14), inset 0 -24px 36px rgba(12, 13, 12, 0.45)',
                  }}
                />
                <span
                  className="ah-mono pointer-events-none absolute bottom-2.5 left-3 text-[10.5px]"
                  style={{
                    color: 'rgba(238, 240, 236, 0.85)',
                    textShadow: '0 1px 6px rgba(0,0,0,0.85)',
                  }}
                >
                  {activeAvatar.pressCode}
                </span>
              </div>
            </div>
          </div>

          {/* Style swatches & seed composer */}
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="ah-serif text-[1.75rem] leading-[1.08] tracking-[-0.02em]">
                  Edition artwork
                </h2>
                <p className="mt-1 text-[13.5px]" style={{ color: 'var(--muted)' }}>
                  Seeded DiceBear SVG pressed locally from your handle or any phrase.
                </p>
              </div>
              <span className="ah-meta-pill ah-meta-pill--accent shrink-0">
                {activeStyleMeta.label} · {activeStyleMeta.subtitle}
              </span>
            </div>

            {/* 5 CC0 DiceBear Styles with live mini swatches */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5" role="group" aria-label="Avatar style">
              {styleThumbnails.map((item) => {
                const selected = item.id === avatarStyle;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleStyleSelect(item.id)}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-all duration-150 hover:border-[#7fb896]/50"
                    style={{
                      borderColor: selected ? 'var(--accent)' : 'var(--line)',
                      backgroundColor: selected
                        ? 'rgba(127, 184, 150, 0.12)'
                        : 'rgba(238, 240, 236, 0.025)',
                    }}
                  >
                    <img
                      src={item.preview.dataUri}
                      alt=""
                      aria-hidden="true"
                      className="h-7 w-7 shrink-0 rounded-md border"
                      style={{ borderColor: 'rgba(238, 240, 236, 0.14)' }}
                    />
                    <span
                      className="truncate text-[12.5px] font-medium"
                      style={{ color: selected ? 'var(--ink)' : 'var(--ink-soft)' }}
                    >
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Seed input + Remix / Reset / Download */}
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <label className="relative flex-1">
                <span className="sr-only">Avatar seed</span>
                <input
                  type="text"
                  value={avatarSeed}
                  maxLength={64}
                  onChange={(e) => handleSeedInput(e.target.value)}
                  placeholder="Enter any seed phrase or lyric"
                  className="ah-mono h-[40px] w-full rounded-full border px-4 text-[12.5px] outline-none transition-colors focus:border-[#7fb896]"
                  style={{
                    borderColor: 'var(--line-strong)',
                    backgroundColor: 'rgba(12, 13, 12, 0.72)',
                    color: 'var(--ink)',
                  }}
                />
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRemix}
                  className="ah-btn-secondary h-[40px]"
                >
                  <Dices className={`h-4 w-4 transition-transform duration-300 ${remixing ? 'rotate-180' : ''}`} />
                  Remix
                </button>

                {isCustomSeed ? (
                  <button
                    type="button"
                    onClick={handleResetSeed}
                    aria-label="Reset avatar seed"
                    className="ah-btn-secondary h-[40px]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={handleDownloadSvg}
                  aria-label="Download avatar SVG"
                  className="ah-btn-secondary h-[40px]"
                >
                  <Download className="h-3.5 w-3.5" />
                  SVG
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Editorial split ledger */}
      <section className="relative z-10 grid gap-6 lg:grid-cols-12">
        {/* Application identity ledger */}
        <div
          className="flex flex-col justify-between gap-5 rounded-2xl border p-6 lg:col-span-5"
          style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}
        >
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[15px] font-medium">
                <ShieldCheck className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                Application account
              </div>
              <span className="ah-meta-pill">Neon Auth</span>
            </div>

            <dl className="divide-y border-t text-[14px]" style={{ borderColor: 'var(--line)' }}>
              <div className="flex items-center justify-between gap-3 py-3.5" style={{ borderColor: 'var(--line)' }}>
                <dt style={{ color: 'var(--muted)' }}>Name</dt>
                <dd className="font-medium">{user.name}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-3.5" style={{ borderColor: 'var(--line)' }}>
                <dt style={{ color: 'var(--muted)' }}>Email</dt>
                <dd className="truncate font-medium">{user.email}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-3.5" style={{ borderColor: 'var(--line)' }}>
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
              <div className="flex items-center justify-between gap-3 py-3.5" style={{ borderColor: 'var(--line)' }}>
                <dt style={{ color: 'var(--muted)' }}>Sign-in method</dt>
                <dd className="ah-mono text-[12px]" style={{ color: 'var(--ink-soft)' }}>
                  {loginMethod}
                </dd>
              </div>
            </dl>
          </div>

          <p className="border-t pt-4 text-[12.5px] leading-[1.55]" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
            Discovery requests run directly in your browser and never require an account. Sign in only
            when saving sequences to your Spotify library.
          </p>
        </div>

        {/* Connected music services */}
        <div
          className="flex flex-col gap-4 rounded-2xl border p-6 lg:col-span-7"
          style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[15px] font-medium">
              <Music2 className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
              Connected music services
            </div>
            <span className="ah-meta-pill shrink-0">Encrypted server tokens</span>
          </div>

          <p className="text-[13.5px] leading-[1.55]" style={{ color: 'var(--muted)' }}>
            Music connections grant playlist creation only and stay isolated from your Afterhours sign-in.
            Access and refresh tokens remain encrypted on the server.
          </p>

          <div className="divide-y border-y" style={{ borderColor: 'var(--line)' }}>
            {/* Spotify */}
            <div className="flex flex-wrap items-center justify-between gap-4 py-4.5" style={{ borderColor: 'var(--line)' }}>
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2.5">
                  <span
                    className="inline-block h-2 w-2 rounded-full"
                    aria-hidden="true"
                    style={{
                      backgroundColor: spotify ? 'var(--accent)' : 'var(--muted)',
                      boxShadow: spotify ? '0 0 10px rgba(127, 184, 150, 0.7)' : 'none',
                    }}
                  />
                  <span className="text-[15.5px] font-medium">Spotify</span>
                  <span
                    className="ah-mono text-[11.5px]"
                    style={{ color: spotify ? 'var(--accent)' : 'var(--muted)' }}
                  >
                    {spotify ? 'Connected' : spotifyOAuthConfigured ? 'Not connected' : 'Setup required'}
                  </span>
                </div>
                {spotify ? (
                  <p className="pl-4.5 text-[13px]" style={{ color: 'var(--muted)' }}>
                    {spotify.providerDisplayName || spotify.providerEmail || 'Spotify user'}
                    {spotify.providerEmail ? ` · ${spotify.providerEmail}` : ''}
                  </p>
                ) : (
                  <p className="pl-4.5 text-[13px]" style={{ color: 'var(--muted)' }}>
                    Read email · Create private and public playlists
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
              <div className="flex items-center gap-2.5">
                <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--line-strong)' }} aria-hidden="true" />
                <div>
                  <p className="text-[15.5px] font-medium" style={{ color: 'var(--ink-soft)' }}>Apple Music</p>
                  <p className="text-[13px]" style={{ color: 'var(--muted)' }}>Future playlist export integration.</p>
                </div>
              </div>
              <span className="ah-meta-pill">Planned</span>
            </div>

            {/* YouTube Music (future) */}
            <div className="flex flex-wrap items-center justify-between gap-4 py-4" style={{ borderColor: 'var(--line)' }}>
              <div className="flex items-center gap-2.5">
                <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--line-strong)' }} aria-hidden="true" />
                <div>
                  <p className="text-[15.5px] font-medium" style={{ color: 'var(--ink-soft)' }}>YouTube Music</p>
                  <p className="text-[13px]" style={{ color: 'var(--muted)' }}>Future playlist export integration.</p>
                </div>
              </div>
              <span className="ah-meta-pill">Planned</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
