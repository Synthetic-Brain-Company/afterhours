# Implementation Plan — Phased Delivery

> Follows a strict one-phase-at-a-time workflow. Phase 1 is complete; Phase 2 awaits approval and open-decision confirmation.

## Phase Summary

| Phase | Scope | Exit Gate |
|---|---|---|
| **1. Architecture & Feasibility** | Repo inspection, provider/quota verification, Spotify Feb 2026 verification, schema design, licensing matrix | Completed (`docs/*.md`) |
| **2. Frontend (Editorial UI)** | Scaffold Next.js App Router + Tailwind + shadcn/ui + Lucide; homepage, input, mood prompts, loading experience, results UI (using typed mock *structure* clearly marked dev-only, never fake production tracks); `design-taste-frontend` checks | Responsive `1440→320`, `gate.mjs` pass, keyboard/a11y checks |
| **3. AI Provider Layer** | `lib/ai/` abstraction (`gemini`, `groq`, `openrouter`), Zod schemas, timeouts, retry/backoff, quota detection, fallback chain, token/input caps, unit & fallback tests | All unit + simulated-429 fallback tests pass; live smoke test with user-supplied key |
| **4. Music Intelligence & Catalogue** | Drizzle + Neon migrations (`pgvector`), MusicBrainz (1 req/s throttled) + ListenBrainz adapters, track resolver (remaster/live/cover handling), Python offline pipeline (`librosa` ISC default; optional isolated research adapters), seed mechanism for dev, initial 500–1,000 track import | Migrations verified on Neon branch; catalogue completeness & provenance checks pass |
| **5. Recommendation Engine** | Preference vectors, `pgvector` HNSW candidate retrieval, configurable hybrid scoring (`0.35 / 0.30 / 0.20 / 0.15`), negative constraints, artist/version diversity, mood-regulation sequencing, evaluation vs genre-only baseline | Unit tests, similarity tests, baseline comparison report |
| **6. Spotify Integration** | Single app-account OAuth refresh token flow, `GET /search` (limit ≤ 10), `POST /me/playlists`, `POST /playlists/{id}/items`, verified URL generation, automatic fallback to track links on `403`/unavailable | Live smoke test against user's Premium dev-mode app; never invents URLs |
| **7. Testing, Review & Deployment** | E2E tests, privacy audit (no cookies/PII/raw-prompt persistence), cost audit, Cloudflare OpenNext config, README, `.env.example`, deployment & cost docs | All tests green; privacy & cost checklists signed off |

## Operating Cost Model (Target: Near $0 in Dev / Early Launch)

| Component | Dev / Early Free Path | Low-Cost Commercial Path |
|---|---|---|
| Web + API hosting | Cloudflare Workers Free ($0, 100k req/day) | Cloudflare Workers Paid ($5/mo if 10 ms CPU cap hit) or Vercel Pro ($20/dev/mo) |
| Database + vectors | Neon Free ($0, 1 GB, 100 CU-hrs/mo) | Neon Launch (pay-as-you-go beyond 1 GB / 100 CU-hrs) |
| Primary LLM | Gemini Flash Free Tier ($0; training disclaimer) | Gemini Flash Paid Tier (cents per thousand short extractions; no training) |
| Fallback LLM | Groq Free Tier ($0, org RPM/RPD caps) | Groq pay-as-you-go (only when primary down) |
| Experimental LLM | OpenRouter `:free` (50 RPD free; 1,000 RPD after $10 one-time credit) | Optional |
| Audio pipeline | Offline local Python job ($0, no GPU server) | One-off batch container runs on catalogue imports only |
| DNS / CDN / Security | Cloudflare Free ($0) | Cloudflare Free ($0) |
| Spotify app account | Existing Spotify Premium account (required by Dev Mode) | Extended Quota requires registered business + launch scale |

## Testing Strategy

1. **Unit tests (Vitest):** Zod preference-extraction schemas, AI fallback/retry state machine, hybrid scoring weights & renormalization, negative constraints, diversity caps, track-title variant parsing & ambiguity detection, sequencing smoothness metrics.
2. **Database / similarity tests:** `pgvector` cosine distance queries against seeded fixtures on a Neon test branch; verify `license_scope = 'commercial_ok'` filter works.
3. **Privacy tests:** Assert `/api/discover` sets no tracking cookies, persists zero raw visitor prose in DB/logs, and strips PII-like metadata from `recommendation_runs`.
4. **Offline evaluation:** Compare hybrid engine (`emotional + musical + lyrical + discovery`) against a genre-only baseline across a curated benchmark prompt set covering `match`, `change`, `maintain`, and `process` modes plus negative constraints. Measure emotional fit, musical similarity, artist diversity, transition smoothness, and discovery rate (never claim formal scientific validation without human listener trials).
5. **UI / responsive tests:** `design-taste-frontend` checker + layout verification across `1440`, `1024`, `820`, `768`, `390`, `320`, plus mobile touch targets and focus visibility.

## Confirmed Project Decisions (Phase 1 Sign-Off)

1. **Usage mode:** Non-commercial research / portfolio project. (Offline Essentia, openSMILE, and DEAM benchmarking allowed; Vercel Hobby and Gemini Free Tier usable with clear visitor privacy disclosure.)
2. **Spotify account:** No active Spotify Premium account currently available. Under Spotify's February 2026 Development Mode rules, automatic playlist creation requires a Premium-backed app account; therefore the app defaults cleanly to **verified individual track links & honest fallback status** until a Premium account is configured.
3. **Product name:** **Afterhours** (confirmed working title).
4. **Hosting:** **Vercel** (Hobby plan, aligned with non-commercial scope).
5. **Phase 2 approval:** Approved — scaffolding Next.js App Router monorepo and building the editorial frontend.
