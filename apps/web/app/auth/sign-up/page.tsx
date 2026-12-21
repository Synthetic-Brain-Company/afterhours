'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { authClient } from '@/lib/auth/client';
import { AuthShell, GoogleIcon } from '@/components/auth/auth-shell';

export default function SignUpPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState<'email' | 'google' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setPending('email');
    try {
      const cleanEmail = email.trim();
      const { error: authError } = await authClient.signUp.email({
        name: name.trim(),
        email: cleanEmail,
        password,
      });
      if (authError) {
        setError(authError.message || 'Could not create account.');
        setPending(null);
        return;
      }
      router.replace(`/auth/verify-email?email=${encodeURIComponent(cleanEmail)}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed. Try again.');
      setPending(null);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setPending('google');
    try {
      const { error: socialError } = await authClient.signIn.social({
        provider: 'google',
        callbackURL: `${window.location.origin}/account`,
      });
      if (socialError) {
        setError(socialError.message || 'Google sign-up could not start.');
        setPending(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-up failed.');
      setPending(null);
    }
  };

  return (
    <AuthShell
      title="Create account"
      subtitle="Powered by Neon Managed Better Auth. You can keep using discovery without signing up."
    >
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
          Sign up with Google
        </button>

        <div className="flex items-center gap-3 text-[12px]" style={{ color: 'var(--muted)' }}>
          <span className="h-px flex-1" style={{ backgroundColor: 'var(--line)' }} />
          <span>or email</span>
          <span className="h-px flex-1" style={{ backgroundColor: 'var(--line)' }} />
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-[13.5px]" style={{ color: 'var(--ink-soft)' }}>
            Name
            <input
              type="text"
              required
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={pending !== null}
              className="rounded-xl border bg-transparent px-3.5 py-2.5 text-[14.5px] outline-none focus:border-[#7fb896]"
              style={{ borderColor: 'var(--line-strong)', color: 'var(--ink)' }}
            />
          </label>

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
            Password (8+ characters)
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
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
            Create account
          </button>
        </form>

        <p className="text-center text-[13.5px]" style={{ color: 'var(--muted)' }}>
          Already have an account?{' '}
          <Link href="/auth/sign-in" className="font-medium no-underline hover:underline" style={{ color: 'var(--ink)' }}>
            Sign in
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
