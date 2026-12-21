'use client';

import { useState, type FormEvent } from 'react';
import { Check, Loader2, ThumbsDown, ThumbsUp } from 'lucide-react';

export function FeedbackWidget({
  runId,
  feedbackToken,
}: {
  runId: string;
  feedbackToken: string;
}) {
  const [thumbs, setThumbs] = useState<'up' | 'down' | null>(null);
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedOnce, setSubmittedOnce] = useState(false);
  const [savedAtLabel, setSavedAtLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (thumbs === null && rating === null && comment.trim().length === 0) {
      setError('Choose thumbs up/down, a 1–10 rating, or leave a short note.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          runId,
          feedbackToken,
          thumbs,
          rating,
          comment: comment.trim() ? comment.trim() : null,
          allowUpdate: submittedOnce,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; updated?: boolean };
      if (!res.ok) {
        setError(body.error ?? 'Could not save feedback.');
        return;
      }
      setSubmittedOnce(true);
      setSavedAtLabel(body.updated ? 'Feedback updated' : 'Thank you — feedback recorded');
    } catch {
      setError('Network error while saving feedback.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Sequence feedback"
      className="border-t pt-10"
      style={{ borderColor: 'var(--line)' }}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="ah-serif text-[1.65rem] leading-tight">
              Did Afterhours understand what you were looking for?
            </h2>
            <p className="mt-1 text-[13.5px]" style={{ color: 'var(--muted)' }}>
              Optional anonymous check-in. No login, email, or browser tracking required.
            </p>
          </div>
          {savedAtLabel ? (
            <span className="inline-flex items-center gap-1.5 text-[13px]" style={{ color: 'var(--accent)' }}>
              <Check className="h-3.5 w-3.5" />
              {savedAtLabel}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-2" role="group" aria-label="Thumbs rating">
            <button
              type="button"
              aria-pressed={thumbs === 'up'}
              onClick={() => setThumbs((v) => (v === 'up' ? null : 'up'))}
              className="ah-pill h-9 px-3.5"
            >
              <ThumbsUp className="h-3.5 w-3.5" />
              Yes
            </button>
            <button
              type="button"
              aria-pressed={thumbs === 'down'}
              onClick={() => setThumbs((v) => (v === 'down' ? null : 'down'))}
              className="ah-pill h-9 px-3.5"
            >
              <ThumbsDown className="h-3.5 w-3.5" />
              Missed
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Overall rating 1 to 10">
            <span className="mr-1.5 text-[13px]" style={{ color: 'var(--muted)' }}>
              Rating
            </span>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
              const active = rating === num;
              return (
                <button
                  key={num}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRating((v) => (v === num ? null : num))}
                  className="ah-mono flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border text-[12px] transition-colors"
                  style={{
                    borderColor: active ? 'var(--accent)' : 'var(--line)',
                    backgroundColor: active ? 'var(--accent-soft)' : 'rgba(238,240,236,0.025)',
                    color: active ? 'var(--accent)' : 'var(--ink-soft)',
                  }}
                >
                  {num}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex-1">
            <span className="sr-only">Optional comment</span>
            <input
              type="text"
              value={comment}
              maxLength={1000}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Optional note on why tracks fit or missed..."
              className="h-[42px] w-full rounded-xl border px-3.5 text-[14px] outline-none transition-colors focus:border-[#7fb896]"
              style={{
                borderColor: 'var(--line-strong)',
                backgroundColor: 'rgba(238,240,236,0.025)',
                color: 'var(--ink)',
              }}
            />
          </label>

          <button type="submit" disabled={submitting} className="ah-btn-secondary h-[42px] shrink-0 px-5">
            {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            {submittedOnce ? 'Update feedback' : 'Send feedback'}
          </button>
        </div>

        {error ? (
          <p role="alert" className="text-[13px]" style={{ color: '#f28b82' }}>
            {error}
          </p>
        ) : null}
      </form>
    </section>
  );
}
