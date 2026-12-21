'use client';

import { Suspense, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { authClient } from '@/lib/auth/client';
import { AuthShell, GoogleIcon } from '@/components/auth/auth-shell';

function safeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/account';
  return raw;
}

function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();
  const nextPath = safeNextPath(params.get('redirectTo'));

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState<'email' | 'google' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setPending('email');
    try {
      const { error: authError } = await authClient.signIn.email({
        email: email.trim(),
        password,
      });
      if (authError) {
        setError(authError.message || 'Invalid email or password.');
        setPending(null);
        return;
      }
      router.replace(nextPath);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Try again.');
      setPending(null);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setPending('google');
    try {
      const callbackURL = `${window.location.origin}${nextPath}`;
      const { error: socialError } = await authClient.signIn.social({
        provider: 'google',
        callbackURL,
      });
      if (socialError) {
        setError(socialError.message || 'Google sign-in could not start.');
        setPending(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
      setPending(null);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <button
        type="button"
        disabled={pending !== null}
        onClick={handleGoogle}
        className="inline-flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-full border px-4 py-2.5 text-[14px] font-medium transition-colors hover:border-[#7fb896]/60 disabled:opacity-60"
        style={{
          borderColor: 'var(--line-strong)',
          backgroundColor: 'rgba(238, 240, 236, 0.04)',
          color: 'var(--ink)',
        }}
      >
        {pending === 'google' ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleIcon />}
        Continue with Google
      </button>

      <div className="flex items-center gap-3 text-[12px]" style={{ color: 'var(--muted)' }}>
        <span className="h-px flex-1" style={{ backgroundColor: 'var(--line)' }} />
        <span>or email</span>
        <span className="h-px flex-1" style={{ backgroundColor: 'var(--line)' }} />
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-[13.5px]" style={{ color: 'var(--ink-soft)' }}>
          Email
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={pending !== null}
            className="rounded-xl border bg-transparent px-3.5 py-2.5 text-[14.5px] outline-none focus:border-[#7fb896]"
            style={{ borderColor: 'var(--line-strong)', color: 'var(--ink)' }}
          />
        </label>

        <label className="flex flex-col gap-1.5 text-[13.5px]" style={{ color: 'var(--ink-soft)' }}>
          <span className="flex items-center justify-between">
            Password
            <Link
              href="/auth/forgot-password"
              className="text-[12.5px] no-underline hover:underline"
              style={{ color: 'var(--accent)' }}
            >
              Forgot password?
            </Link>
          </span>
          <input
            type="password"
            required
            minLength={8}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={pending !== null}
            className="rounded-xl border bg-transparent px-3.5 py-2.5 text-[14.5px] outline-none focus:border-[#7fb896]"
            style={{ borderColor: 'var(--line-strong)', color: 'var(--ink)' }}
          />
        </label>

        {error ? (
          <p role="alert" className="text-[13px] font-medium" style={{ color: '#f28b82' }}>
            {error}
          </p>
        ) : null}

        <button type="submit" disabled={pending !== null} className="ah-btn-primary w-full justify-center">
          {pending === 'email' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Sign in
        </button>
      </form>

      <p className="text-center text-[13.5px]" style={{ color: 'var(--muted)' }}>
        No account yet?{' '}
        <Link href="/auth/sign-up" className="font-medium no-underline hover:underline" style={{ color: 'var(--ink)' }}>
          Create one
        </Link>
      </p>
      <p className="text-center text-[12px] leading-[1.45]" style={{ color: 'var(--muted)' }}>
        Spotify is connected inside Account settings after sign-in, not used as a login provider.
      </p>
    </div>
  );
}

export default function SignInPage() {
  return (
    <AuthShell
      title="Sign in"
      subtitle="Optional account for connecting Spotify and saving playlists."
    >
      <Suspense fallback={<p className="text-[13.5px]" style={{ color: 'var(--muted)' }}>Loading...</p>}>
        <SignInForm />
      </Suspense>
    </AuthShell>
  );
}
