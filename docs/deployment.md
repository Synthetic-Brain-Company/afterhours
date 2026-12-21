# Deployment Guide — Vercel + Neon PostgreSQL

## 1. Current Production Target

- **GitHub repository:** `Synthetic-Brain-Company/afterhours` (private, branch `main`)
- **Vercel project:** `afterhours` (`prj_HoXUixlkJS9uL52dTvUKVnkR9slp`)
- **Root Directory:** `apps/web`
- **Framework Preset:** `Next.js`
- **Production URL:** `https://afterhours-nine-omega.vercel.app`
- **Domain note:** `afterhours.vercel.app` returned `409 owned-on-other-team` (already claimed globally by another Vercel project). Attach a custom domain or an alternate `*.vercel.app` alias in Vercel Project Settings → Domains.

## 2. Environment Variables

Configure these in **Vercel Project Settings → Environment Variables** (never commit secrets to `.env.example`):

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | For live `pgvector` recommendations | Use the **pooled** Neon URL (hostname with `-pooler`) for Vercel runtime queries. |
| `DATABASE_URL_UNPOOLED` | Local/CI migrations only | Use the **direct** Neon URL (no `-pooler`) when running `npm run db:migrate`. |
| `AI_PRIMARY_PROVIDER` | Yes (`gemini`) | Already set on Vercel. |
| `AI_FALLBACK_PROVIDER` | Optional (`groq`) | Already set on Vercel. |
| `GEMINI_API_KEY` | For live AI extraction | From Google AI Studio. Free tier may review prompts; avoid personal data. |
| `GEMINI_MODEL` | With `GEMINI_API_KEY` | Current Flash model ID (configurable; never hardcoded). |
| `GROQ_API_KEY` | Optional fallback | Used automatically on primary quota/429 errors. |
| `GROQ_MODEL` | With `GROQ_API_KEY` | Current open model ID from Groq Console. |
| `OPENROUTER_API_KEY` | Optional experimental | Only `:free` models or `openrouter/free` allowed by default. |
| `OPENROUTER_MODEL` | With `OPENROUTER_API_KEY` | Must end in `:free` unless `AI_ALLOW_PAID_OPENROUTER=true`. |
| `ENABLE_LASTFM` | No (`false`) | Already set to `false` on Vercel. |
| `MUSICBRAINZ_USER_AGENT` | Yes | Descriptive UA with contact address (already set on Vercel). |
| `SPOTIFY_CLIENT_ID` | Optional (Phase 6) | Requires active **Spotify Premium** developer account. |
| `SPOTIFY_CLIENT_SECRET` | Optional (Phase 6) | Server-only secret. |
| `SPOTIFY_REFRESH_TOKEN` | Optional (Phase 6) | Single app-controlled account token. |

When `DATABASE_URL` is absent, `/api/discover` safely degrades to preview mode. When Spotify credentials are absent or return `403`, results fall back honestly to verified `open.spotify.com/search/...` links.

## 3. Database Migration & Seed

Run locally from `apps/web/` using a **direct** (non-pooled) URL in `.env.local`:

```bash
npm run db:migrate
npm run db:seed
```

To expand the catalogue beyond the 12 `dev-seed` tracks using offline audio analysis (only licensed/public-domain audio — never copyrighted streaming downloads):

```bash
pip install -r services/music-engine/requirements.txt
python services/music-engine/analysis/extract_features.py path/to/licensed-track.wav --out track.json
```

## 4. Verification & Smoke Checks

```bash
# Unit, fallback, recommendation, baseline, Spotify, and privacy tests
npm test

# TypeScript check and production build
npm run typecheck
npm run build

# Live HTTP + security header + privacy E2E smoke test
node apps/web/tests/smoke-live.mjs https://afterhours-nine-omega.vercel.app
```

## 5. Rollback

Every push to `main` creates an immutable Vercel deployment. To roll back immediately, open Vercel Dashboard → Project `afterhours` → **Deployments**, select the previous `READY` production deployment, and click **Promote to Production**.
