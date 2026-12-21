# Afterhours — Emotion-Based Music Discovery Engine

Non-commercial research and portfolio web application that maps a listener's natural-language song or mood description into structured emotional and musical vectors grounded in music psychology research.

**Zero external AI inference APIs.** Natural-language understanding runs locally inside the visitor's browser using **Transformers.js** (`Xenova/all-MiniLM-L6-v2`, quantized `q8`, ~23 MB, Apache-2.0) with automatic `WebGPU → WebAssembly → deterministic rules` fallback. Raw visitor prompts never leave the browser.

## Status

- **Frontend:** Minimal editorial studio UI (`/`, `/how-it-works`, `/results`), sage-mint palette, responsive mobile-first.
- **In-Browser AI:** `apps/web/lib/browser-ai/` — `MusicUnderstandingProvider` abstraction, lazy-loaded `Xenova/all-MiniLM-L6-v2`, WebGPU detection, WASM fallback, low-memory/timeout protection, deterministic rule fallback, strict Zod validation.
- **Music Intelligence & Catalogue:** Neon PostgreSQL + `pgvector` HNSW with **940 active tracks** (`928` CC0 AcousticBrainz Essentia features + `12` curated dev-seed anchors), MusicBrainz 1 req/s client, ambiguity-safe resolver, offline Python importers (`services/music-engine/`).
- **Recommendation Engine:** Hybrid deterministic scoring (`0.35` emotional / `0.30` musical / `0.20` lyrical / `0.15` discovery), artist diversity caps, Saarikallio mood-regulation sequencing, non-identifying `recommendation_runs` telemetry.
- **Spotify Integration:** Honest fallback to verified `open.spotify.com/search/...` links when no Premium-backed developer account is configured; server-side `POST /me/playlists` + `/items` when enabled.
- **Deployment:** Vercel Hobby (`https://afterhours-nine-omega.vercel.app`).

## Project Structure

```text
afterhours/
├── apps/web/
│   ├── app/                  # Next.js App Router pages & API routes
│   ├── components/           # Discovery studio, turntable, sleeves, plots
│   ├── lib/
│   │   ├── browser-ai/       # In-browser Transformers.js + rule fallback
│   │   ├── ai/schemas.ts     # Shared strict Zod validation schemas
│   │   ├── db/               # Drizzle schema, migrations, seed & importer
│   │   ├── music/            # Normalization, MusicBrainz client, resolver
│   │   ├── recommendation/   # Vectors, ranking, diversity, sequencing, pgvector
│   │   └── spotify/          # Refresh-token auth, search, playlist fallback
│   └── tests/                # Unit, privacy, and live E2E smoke tests
├── packages/shared/          # GEMS-9 / MUSIC-5 constants & shared types
├── services/music-engine/    # Offline Python audio & AcousticBrainz scripts
├── database/                 # SQL migrations (0001_init.sql)
└── docs/                     # Architecture, feasibility, schema, deployment
```

## Quick Start

```bash
npm install
npm run dev
```

Copy `.env.example` to `.env.local` and set `DATABASE_URL` (pooled Neon URL) if connecting live recommendations. **No AI API keys are needed.**

## Commands

```bash
npm test                                    # Unit + privacy audit tests
npm run typecheck                           # TypeScript check
npm run build                               # Production Next.js build
npm run test:e2e --workspace=apps/web       # Live E2E smoke check
npm run db:import-catalogue --workspace=apps/web
```

## Privacy & Remaining External Dependencies

- No visitor accounts, authentication, cookies, or tracking scripts.
- No OpenAI, Gemini, Groq, OpenRouter, or other hosted LLM APIs.
- Raw text descriptions stay in the browser; only compact structured preference vectors and optional reference song metadata reach `/api/discover`.
- External dependencies remaining:
  - **Hugging Face CDN** serves static quantized model weights (~23 MB) on first browser use (cached locally in browser storage).
  - **Neon PostgreSQL (`pgvector`)** stores the public music catalogue and non-identifying operational counts.
  - **MusicBrainz / AcousticBrainz** (metadata & CC0 offline catalogue features) and optional **Spotify Web API** (playlist creation / search).
  - **Vercel** hosts the web app and processes standard HTTP technical metadata (e.g. IP logs).
