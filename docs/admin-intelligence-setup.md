# Recommendation Intelligence, Admin Auth & Retention Setup

## 1. Environment Variables

Configure these server-side variables in `.env.local` (development) and Vercel Project Environment Variables (production):

```env
ADMIN_EMAILS=mridu@indexdaily.in
FEEDBACK_TOKEN_SECRET=<32+ char random secret>
RETENTION_CRON_SECRET=<32+ char random secret>
CRON_SECRET=<32+ char random secret for Vercel Cron>
TRACE_RETENTION_DAYS=90
PROMPT_RETENTION_DAYS=30
FEEDBACK_RETENTION_DAYS=90
```

- `ADMIN_EMAILS`: Comma-separated list of verified emails allowed into `/admin` and `/api/admin/**`. Emails are trimmed and lowercased server-side. Never trust frontend-supplied roles or emails.
- `FEEDBACK_TOKEN_SECRET`: Signs anonymous run-scoped feedback tokens (`runId` + TTL) via HMAC-SHA256. Falls back to `TOKEN_ENCRYPTION_KEY` / `NEON_AUTH_COOKIE_SECRET` if omitted in dev, but setting an explicit `FEEDBACK_TOKEN_SECRET` in production is recommended.
- `RETENTION_CRON_SECRET` / `CRON_SECRET`: Required Bearer token for `GET /api/admin/retention` scheduled cleanup runs (scheduled daily at `03:00 UTC` via `apps/web/vercel.json`).

## 2. Database Migration

Run the migration script from `apps/web`:

```bash
cd apps/web
npm run db:migrate
```

This applies `database/migrations/0004_recommendation_intelligence.sql` non-destructively, extending `recommendation_runs` and creating `recommendation_traces`, `recommendation_candidates`, `recommendation_results`, `recommendation_feedback`, `recommendation_events`, and `admin_audit_logs`.

## 3. Granting First Administrator Access

1. Set `ADMIN_EMAILS=mridu@indexdaily.in` in your deployment environment variables (and locally in `.env.local`).
2. Register and verify `mridu@indexdaily.in` via Neon Managed Better Auth (`/auth/sign-up` → email verification, or Google login if matching that email).
3. Access `/admin` — the server verifies BOTH `user.emailVerified === true` AND normalized membership in `ADMIN_EMAILS`.
4. To add future administrators, append their verified email to `ADMIN_EMAILS` (comma-separated, no code changes required).

## 4. Privacy Policy Disclosure Updates Required Before Release

Update public privacy disclosures (`/how-it-works#privacy` and any terms/privacy notices) before shipping this branch to production:

1. Disclose that Afterhours now logs **non-identifying technical recommendation traces** (model backend, extracted scores, candidate scores, latency, and delivered track IDs) keyed to a random run UUID for `90` days (`TRACE_RETENTION_DAYS`).
2. Disclose that **raw prompt text is NOT saved by default** unless the visitor explicitly checks opt-in consent under Preferences, in which case PII is redacted and the prompt is purged automatically after `30` days (`PROMPT_RETENTION_DAYS`).
3. Disclose that **anonymous sequence feedback** (thumbs vote, `1–10` rating, optional comment) uses a temporary run-scoped signed token without visitor login, IP logging, or tracking cookies, and expires after `90` days (`FEEDBACK_RETENTION_DAYS`).
4. Clarify that aggregate run counts and algorithm metrics remain retained without prompts or comments for long-term quality comparison.
