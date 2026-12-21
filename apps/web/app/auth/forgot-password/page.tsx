'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Check, Loader2 } from 'lucide-react';
import { authClient } from '@/lib/auth/client';
import { AuthShell } from '@/components/auth/auth-shell';

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<'request' | 'reset' | 'done'>('request');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRequestCode = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const { error: sendErr } = await authClient.emailOtp.sendVerificationOtp({
        email: email.trim(),
        type: 'forget-password',
      });
      if (sendErr) {
        setError(sendErr.message || 'Could not send reset code.');
      } else {
        setStep('reset');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setPending(false);
    }
  };

  const handleReset = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setPending(true);
    try {
      const { error: resetErr } = await authClient.emailOtp.resetPassword({
        email: email.trim(),
        otp: otp.trim(),
        password: newPassword,
      });
      if (resetErr) {
        setError(resetErr.message || 'Could not reset password.');
      } else {
        setStep('done');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthShell
      title="Reset password"
      subtitle="We send a one-time reset code to your email address. Existing sessions are revoked after reset."
    >
      {step === 'request' ? (
        <form onSubmit={handleRequestCode} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-[13.5px]" style={{ color: 'var(--ink-soft)' }}>
            Email
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={pending}
              className="rounded-xl border bg-transparent px-3.5 py-2.5 text-[14.5px] outline-none focus:border-[#7fb896]"
              style={{ borderColor: 'var(--line-strong)', color: 'var(--ink)' }}
            />
          </label>
          {error ? (
            <p role="alert" className="text-[13px] font-medium" style={{ color: '#f28b82' }}>
              {error}
            </p>
          ) : null}
          <button type="submit" disabled={pending} className="ah-btn-primary w-full justify-center">
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Send reset code
          </button>
          <p className="text-center text-[13.5px]" style={{ color: 'var(--muted)' }}>
            <Link href="/auth/sign-in" className="no-underline hover:underline" style={{ color: 'var(--ink)' }}>
              Back to sign in
            </Link>
          </p>
        </form>
      ) : null}

      {step === 'reset' ? (
        <form onSubmit={handleReset} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-[13.5px]" style={{ color: 'var(--ink-soft)' }}>
            6-digit reset code
            <input
              type="text"
              inputMode="numeric"
              required
              maxLength={8}
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              disabled={pending}
              className="ah-mono rounded-xl border bg-transparent px-3.5 py-2.5 text-[16px] tracking-[0.2em] outline-none focus:border-[#7fb896]"
              style={{ borderColor: 'var(--line-strong)', color: 'var(--ink)' }}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[13.5px]" style={{ color: 'var(--ink-soft)' }}>
            New password (8+ characters)
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              disabled={pending}
              className="rounded-xl border bg-transparent px-3.5 py-2.5 text-[14.5px] outline-none focus:border-[#7fb896]"
              style={{ borderColor: 'var(--line-strong)', color: 'var(--ink)' }}
            />
          </label>
          {error ? (
            <p role="alert" className="text-[13px] font-medium" style={{ color: '#f28b82' }}>
              {error}
            </p>
          ) : null}
          <button type="submit" disabled={pending} className="ah-btn-primary w-full justify-center">
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Update password
          </button>
        </form>
      ) : null}

      {step === 'done' ? (
        <div className="flex flex-col gap-4">
          <p className="inline-flex items-center gap-2 text-[14.5px]" style={{ color: 'var(--accent)' }}>
            <Check className="h-4 w-4" />
            Password updated.
          </p>
          <Link href="/auth/sign-in" className="ah-btn-primary w-full justify-center no-underline">
            Sign in with new password
          </Link>
        </div>
      ) : null}
    </AuthShell>
  );
}
