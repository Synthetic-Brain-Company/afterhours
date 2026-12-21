'use client';

import { Suspense, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check, Loader2 } from 'lucide-react';
import { authClient } from '@/lib/auth/client';
import { AuthShell } from '@/components/auth/auth-shell';

function VerifyEmailForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [otp, setOtp] = useState('');
  const [pending, setPending] = useState<'verify' | 'resend' | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatus(null);
    setPending('verify');
    try {
      const { error: verifyErr } = await authClient.emailOtp.verifyEmail({
        email: email.trim(),
        otp: otp.trim(),
      });
      if (verifyErr) {
        setError(verifyErr.message || 'Invalid or expired verification code.');
        setPending(null);
        return;
      }
      setStatus('Email verified. Redirecting...');
      router.replace('/account');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
      setPending(null);
    }
  };

  const handleResend = async () => {
    if (!email.trim()) {
      setError('Enter your email address first.');
      return;
    }
    setError(null);
    setStatus(null);
    setPending('resend');
    try {
      const { error: sendErr } = await authClient.emailOtp.sendVerificationOtp({
        email: email.trim(),
        type: 'email-verification',
      });
      if (sendErr) {
        setError(sendErr.message || 'Could not send verification code.');
      } else {
        setStatus('Sent a fresh 6-digit code to your inbox.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend code.');
    } finally {
      setPending(null);
    }
  };

  return (
    <form onSubmit={handleVerify} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-[13.5px]" style={{ color: 'var(--ink-soft)' }}>
        Email
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={pending !== null}
          className="rounded-xl border bg-transparent px-3.5 py-2.5 text-[14.5px] outline-none focus:border-[#7fb896]"
          style={{ borderColor: 'var(--line-strong)', color: 'var(--ink)' }}
        />
      </label>

      <label className="flex flex-col gap-1.5 text-[13.5px]" style={{ color: 'var(--ink-soft)' }}>
        6-digit verification code
        <input
          type="text"
          inputMode="numeric"
          required
          maxLength={8}
          placeholder="123456"
          value={otp}
          onChange={(e) => setOtp(e.target.value)}
          disabled={pending !== null}
          className="ah-mono rounded-xl border bg-transparent px-3.5 py-2.5 text-[16px] tracking-[0.2em] outline-none focus:border-[#7fb896]"
          style={{ borderColor: 'var(--line-strong)', color: 'var(--ink)' }}
        />
      </label>

      {error ? (
        <p role="alert" className="text-[13px] font-medium" style={{ color: '#f28b82' }}>
          {error}
        </p>
      ) : null}
      {status ? (
        <p className="inline-flex items-center gap-1.5 text-[13px]" style={{ color: 'var(--accent)' }}>
          <Check className="h-4 w-4" />
          {status}
        </p>
      ) : null}

      <button type="submit" disabled={pending !== null} className="ah-btn-primary w-full justify-center">
        {pending === 'verify' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        Verify email
      </button>

      <div className="flex items-center justify-between text-[13px]">
        <button
          type="button"
          onClick={handleResend}
          disabled={pending !== null}
          className="cursor-pointer border-0 bg-transparent p-0 font-medium hover:underline"
          style={{ color: 'var(--accent)' }}
        >
          {pending === 'resend' ? 'Sending...' : 'Resend code'}
        </button>
        <Link href="/account" className="no-underline hover:underline" style={{ color: 'var(--muted)' }}>
          Skip for now
        </Link>
      </div>
    </form>
  );
}

export default function VerifyEmailPage() {
  return (
    <AuthShell
      title="Verify email"
      subtitle="Enter the one-time code sent to your email address."
    >
      <Suspense fallback={<p className="text-[13.5px]" style={{ color: 'var(--muted)' }}>Loading...</p>}>
        <VerifyEmailForm />
      </Suspense>
    </AuthShell>
  );
}
