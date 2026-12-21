# Afterhours — Emotion-Based Music Discovery Engine

Non-commercial research and portfolio web application that maps a listener's natural-language song or mood description into structured emotional and musical vectors grounded in music psychology research.

## Status

- **Phase 1 — Architecture & Feasibility:** Complete ([docs/](docs/))
- **Phase 2 — Editorial Frontend:** Complete (minimal `/`, `/how-it-works`, `/results`)
- **Phase 3 — AI Provider Layer:** Complete (`apps/web/lib/ai/`, `/api/discover`, `/api/health`)
- **Phase 4 — Music Intelligence & Catalogue:** Complete (Neon `pgvector` schema & live migration, Drizzle ORM, dev seed, MusicBrainz 1 req/s client, ambiguity-safe resolver, offline Python `librosa` pipeline)
- **Phase 5 — Recommendation Engine:** Complete (`apps/web/lib/recommendation/`, live `pgvector` retrieval in `POST /api/discover`, configurable `0.35 / 0.30 / 0.20 / 0.15` hybrid weights, diversity caps, mood-regulation sequencing, non-identifying `recommendation_runs` logging, genre-baseline comparison test)
- **Phase 6 — Spotify Integration:** Complete (`apps/web/lib/spotify/` — refresh-token auth, `GET /v1/search` `limit<=10`, `POST /v1/me/playlists`, `POST /v1/playlists/{id}/items`, honest fallback to search links without Premium)
- **Phase 7 — Testing, Privacy, Cost & Deployment:** Complete (hardened security headers, automated privacy audit tests, live E2E smoke test, deployment/cost/privacy docs, deployed on Vercel)

## Project Structure

```text
afterhours/
├── apps/web/             # Next.js App Router + TypeScript + Tailwind v4 + Lucide
├── packages/shared/      # Shared types, GEMS-9/MUSIC constants, scoring defaults
├── services/music-engine/# Offline Python audio pipeline (Phase 4)
├── database/             # Drizzle ORM schema & migrations (Phase 4)
└── docs/                 # Architecture, feasibility, database schema, implementation plan
```

## Quick Start (Phase 2)

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Visit `/results` directly or submit a prompt from the composer to preview the ephemeral sequence flow.

## Privacy & Spotify Notes

- No visitor accounts, authentication, cookies, or tracking scripts.
- Phase 2 preview stores the draft solely in browser `sessionStorage` and provides a one-click clear control.
- Automatic Spotify playlist creation requires an active Spotify Premium developer account (not configured in this build). Track rows use honest Spotify search links instead of fabricated track or playlist URLs.
- Hosting target: **Vercel Hobby** (non-commercial scope).

## Documentation

- [docs/architecture.md](docs/architecture.md)
- [docs/feasibility-and-licensing.md](docs/feasibility-and-licensing.md)
- [docs/database-schema.md](docs/database-schema.md)
- [docs/implementation-plan.md](docs/implementation-plan.md)
- [docs/deployment.md](docs/deployment.md)
- [docs/cost-and-privacy.md](docs/cost-and-privacy.md)
