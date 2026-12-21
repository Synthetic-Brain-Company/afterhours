import { NextResponse } from 'next/server';
import { neon } from '@neondatabase/serverless';
import { z } from 'zod';
import { getClientKey, SlidingWindowRateLimiter } from '@/lib/privacy/rate-limit';
import { verifyFeedbackToken } from '@/lib/telemetry/feedback-token';
import { redactPii } from '@/lib/telemetry/redact';
import { getRetentionConfig } from '@/lib/telemetry/runs';

const feedbackLimiter = new SlidingWindowRateLimiter(12, 60_000);

const FeedbackSubmissionSchema = z
  .object({
    runId: z.string().uuid('Invalid recommendation run ID.'),
    feedbackToken: z.string().trim().min(10).max(200),
    thumbs: z.enum(['up', 'down']).nullable().optional(),
    rating: z
      .number()
      .int('Rating must be a whole number from 1 to 10.')
      .min(1, 'Rating must be between 1 and 10.')
      .max(10, 'Rating must be between 1 and 10.')
      .nullable()
      .optional(),
    comment: z.string().trim().max(1000, 'Comment must be 1,000 characters or fewer.').nullable().optional(),
    allowUpdate: z.boolean().default(false),
  })
  .refine(
    (d) => d.thumbs !== undefined && d.thumbs !== null || (d.rating !== undefined && d.rating !== null) || Boolean(d.comment && d.comment.length > 0),
    { message: 'Provide thumbs up/down, a 1–10 rating, or a short comment.' }
  );

export async function POST(request: Request) {
  const limit = feedbackLimiter.check(getClientKey(request));
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many feedback requests. Wait briefly before trying again.', code: 'RATE_LIMITED' },
      { status: 429, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Request body must be valid JSON.', code: 'INVALID_JSON' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const parsed = FeedbackSubmissionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid feedback input.', code: 'VALIDATION_ERROR' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const { runId, feedbackToken, thumbs, rating, comment, allowUpdate } = parsed.data;
  if (!verifyFeedbackToken(feedbackToken, runId)) {
    return NextResponse.json(
      { error: 'Feedback session token is invalid or expired.', code: 'INVALID_FEEDBACK_TOKEN' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return NextResponse.json(
      { error: 'Database is not configured.', code: 'DB_UNAVAILABLE' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const sql = neon(databaseUrl);
  const runRows = (await sql.query(
    `SELECT id FROM recommendation_runs WHERE id = $1::uuid LIMIT 1`,
    [runId]
  )) as Array<{ id: string }>;

  if (runRows.length === 0) {
    return NextResponse.json(
      { error: 'Recommendation run not found.', code: 'RUN_NOT_FOUND' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const existing = (await sql.query(
    `SELECT id FROM recommendation_feedback WHERE run_id = $1::uuid LIMIT 1`,
    [runId]
  )) as Array<{ id: string }>;

  if (existing.length > 0 && !allowUpdate) {
    return NextResponse.json(
      { error: 'Feedback was already submitted for this run.', code: 'DUPLICATE_FEEDBACK' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const retention = getRetentionConfig();
  const expiresAt = new Date(Date.now() + retention.feedbackDays * 86_400_000).toISOString();
  const cleanComment = comment && comment.trim().length > 0 ? redactPii(comment.trim()) : null;

  const saved = (await sql.query(
    `
    INSERT INTO recommendation_feedback (run_id, thumbs, rating, comment, comment_redacted, expires_at)
    VALUES ($1::uuid, $2, $3, $4, $5, $6::timestamptz)
    ON CONFLICT (run_id) DO UPDATE
      SET thumbs = COALESCE(EXCLUDED.thumbs, recommendation_feedback.thumbs),
          rating = COALESCE(EXCLUDED.rating, recommendation_feedback.rating),
          comment = COALESCE(EXCLUDED.comment, recommendation_feedback.comment),
          comment_redacted = EXCLUDED.comment_redacted OR recommendation_feedback.comment_redacted,
          updated_at = now()
    RETURNING id, run_id, thumbs, rating, created_at, updated_at
    `,
    [
      runId,
      thumbs ?? null,
      rating ?? null,
      cleanComment?.text ?? null,
      Boolean(cleanComment?.redacted),
      expiresAt,
    ]
  )) as Array<{
    id: string;
    run_id: string;
    thumbs: 'up' | 'down' | null;
    rating: number | null;
    created_at: string;
    updated_at: string;
  }>;

  return NextResponse.json(
    {
      saved: true,
      updated: existing.length > 0,
      feedback: {
        id: saved[0].id,
        runId: saved[0].run_id,
        thumbs: saved[0].thumbs,
        rating: saved[0].rating,
        updatedAt: saved[0].updated_at,
      },
    },
    { status: existing.length > 0 ? 200 : 201, headers: { 'Cache-Control': 'no-store' } }
  );
}
