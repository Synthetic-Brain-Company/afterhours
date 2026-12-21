# Architecture — Emotion-Based Music Discovery Engine

> **Phase 1 deliverable.** Status: Architecture & Feasibility complete. No application code has been written yet.

## 1. System Overview

An anonymous, privacy-first web application that accepts a visitor's natural-language music description (a song, artist, or desired feeling), maps it into a scientifically grounded preference profile, retrieves and sequences tracks from a precomputed PostgreSQL/`pgvector` catalogue, and creates a playlist on an application-controlled Spotify account (with verified individual track links as a mandatory fallback).

Key architectural constraint: **LLMs never score or rank the full catalogue.** LLMs are used solely for natural-language understanding (extracting structured preferences and negative constraints) and short recommendation explanations. All emotional/musical matching, diversity enforcement, and sequencing are deterministic.

```text
Visitor (browser, no account, no cookies, no tracking)
   │
   ▼  POST /api/discover  (rate-limited, input length-capped, ephemeral)
Next.js App Router (Route Handler, Node/OpenNext runtime)
   ├── 1. Validate request (Zod) & check abuse/rate limits
   ├── 2. Extract structured PreferenceProfile via AIProvider
   │      (Gemini primary → Groq fallback → optional OpenRouter)
   │      validated strictly with Zod; raw prompt discarded after step 2
   ├── 3. Resolve reference track(s) (local DB → MusicBrainz → Spotify search)
   ├── 4. Construct preference vectors (emotional, musical, genre, lyrical)
   ├── 5. Candidate retrieval (Neon PostgreSQL + pgvector HNSW + metadata filters)
   ├── 6. Deterministic scoring + diversity reranking + journey sequencing
   ├── 7. Optional short explanations via AIProvider (batched single call)
   └── 8. Spotify integration (application-controlled account)
          ├── Create playlist (POST /me/playlists) + insert items (POST /playlists/{id}/items)
          └── Fallback on 403/quota/unconfigured: return verified Spotify track links only
```

## 2. Scientific Foundation Mapping

The preference profile and precomputed `song_features` vectors implement five established music psychology frameworks. **Important guardrails:** musical taste is never used to diagnose personality or mental health, and the data model distinguishes *expressed emotion* (acoustic/musical cues in the track) from *experienced/desired emotion* (what the listener wants to feel).

| Framework | Reference | Dimensions Stored / Used | Role in Engine |
|---|---|---|---|
| **Circumplex Model of Affect** | Russell (1980) | `valence`, `arousal` (`0.0–1.0` normalized) | Core 2D emotional anchor; smooth transitions in playlist sequencing |
| **Geneva Emotional Music Scale (GEMS-9)** | Zentner, Grandjean & Scherer (2008) | `wonder`, `transcendence`, `tenderness`, `nostalgia`, `peacefulness`, `power`, `joyful_activation`, `tension`, `sadness` | Fine-grained emotional vector for `pgvector` similarity & negative constraints |
| **MUSIC Model** | Rentfrow, Goldberg & Levitin (2011) | `mellow`, `unpretentious`, `sophisticated`, `intense`, `contemporary` | High-level stylistic/preference axis separating mellow acoustic vs intense/complex |
| **Music Mood Regulation** | Saarikallio (2008) | `mode`: `match`, `change`, `maintain`, `process` | Drives sequencing arc (e.g., `change` shifts valence gradually; `maintain` holds steady) |
| **Music-Evoked Nostalgia** | Barrett et al. (2010) | `nostalgia` score, release era proximity, familiarity proxy | Supports nostalgic prompts without assuming autobiographical memories |

## 3. Repository Structure

Workspace root (`c:\Users\mridu\Downloads\afterhours`) is currently empty. Proposed Phase 2+ layout (npm workspaces, since Node `v24.14.1` and npm `11.11.0` are installed; `pnpm` is not currently installed):

```text
afterhours/
├── apps/
│   └── web/
│       ├── app/
│       │   ├── api/discover/route.ts
│       │   ├── api/health/route.ts
│       │   ├── results/page.tsx
│       │   ├── layout.tsx
│       │   └── page.tsx
│       ├── components/
│       ├── lib/
│       │   ├── ai/
│       │   │   ├── provider.ts       # AIProvider interface
│       │   │   ├── factory.ts        # Config-driven primary/fallback chain
│       │   │   ├── gemini.ts         # Google Gemini adapter
│       │   │   ├── groq.ts           # Groq adapter
│       │   │   ├── openrouter.ts     # OpenRouter experimental adapter
│       │   │   ├── schemas.ts        # Zod schemas for structured output
│       │   │   └── errors.ts         # Typed QuotaError, RateLimitError, ValidationError
│       │   ├── music/
│       │   │   ├── musicbrainz.ts    # Throttled (1 req/s) + User-Agent
│       │   │   ├── listenbrainz.ts   # Optional similar-tracks enrichment
│       │   │   ├── lastfm.ts         # Optional non-commercial adapter (feature-flagged)
│       │   │   └── resolver.ts       # Ambiguity-safe track matching
│       │   ├── recommendation/
│       │   │   ├── vectors.ts
│       │   │   ├── retrieve.ts
│       │   │   ├── rank.ts           # Configurable hybrid weights
│       │   │   ├── diversity.ts
│       │   │   └── sequence.ts
│       │   ├── spotify/
│       │   │   ├── auth.ts           # Refresh-token management for single app account
│       │   │   ├── client.ts         # Search + POST /me/playlists + POST /playlists/{id}/items
│       │   │   └── fallback.ts       # Verified track-link fallback
│       │   ├── privacy/
│       │   │   └── rate-limit.ts     # In-memory / edge-safe abuse protection
│       │   └── config.ts             # Env validation (Zod), no hardcoded model IDs
│       └── tests/
├── services/
│   └── music-engine/                 # Offline Python pipeline (never on hot request path)
│       ├── analysis/                 # Audio feature extraction (license-gated adapters)
│       ├── emotion/                  # Emotion prediction & benchmarking
│       ├── embeddings/               # Vector generation & normalization
│       └── scripts/                  # Catalogue import to PostgreSQL
├── packages/
│   └── shared/                       # Shared Zod schemas, constants, vector specs
├── database/
│   ├── schema/                       # Drizzle ORM schema definitions
│   └── migrations/                   # SQL migrations (including pgvector extension)
└── docs/
    ├── architecture.md
    ├── feasibility-and-licensing.md
    ├── database-schema.md
    └── implementation-plan.md
```

## 4. AI Provider Abstraction & Fallback State Machine

### Interface

```typescript
export interface AIProvider {
  readonly name: 'gemini' | 'groq' | 'openrouter';
  generateStructuredOutput<T>(
    prompt: string,
    schema: ZodType<T>,
    options?: GenerationOptions
  ): Promise<T>;
  generateText(prompt: string, options?: GenerationOptions): Promise<string>;
}
```

### Runtime Rules

1. **Zero hardcoded models:** `GEMINI_MODEL`, `GROQ_MODEL`, and `OPENROUTER_MODEL` come strictly from validated environment variables.
2. **No silent paid escalation:** Adapters never fall back to a paid model or an unconfigured provider.
3. **Timeouts & retries:** Per-request `AbortSignal.timeout` (e.g., 8s extraction, 6s explanation); max 1 retry with exponential backoff + jitter on transient `5xx`/network errors only.
4. **Immediate fallback on quota/429:** `QuotaError` / `429` skips retries on the primary provider and invokes `AI_FALLBACK_PROVIDER` (if configured).
5. **Strict validation:** Every structured output is parsed by Zod (`schemas.ts`). Invalid JSON triggers a single repair prompt or falls back; never passed unvalidated downstream.
6. **Input/output caps:** Visitor input capped (e.g., 500 characters) to control token usage and prompt injection surface; `maxOutputTokens` strictly bounded.
7. **Response caching:** Cache *only* normalized, non-identifying reference-track metadata/explanations (never raw visitor prose).

## 5. Recommendation Pipeline

### Configurable Scoring Formula

Initial experimental weights (stored in config, overridable without code changes):

```text
score =
  w_emotion   * emotionalSimilarity   // default 0.35
+ w_musical   * musicalSimilarity     // default 0.30
+ w_lyrical   * lyricalSimilarity     // default 0.20 (falls back gracefully if track has no lyrics vector)
+ w_discovery * discoveryValue        // default 0.15
```

When a lyrical embedding is unavailable for a candidate track, weights renormalize across available modalities (`emotion`, `musical`, `discovery`) and flag reduced modality coverage internally rather than assigning an artificial `0`.

### Negative Constraints

Hard filters and soft penalties extracted from visitor input (e.g., `avoid_excessive_sadness: true`) apply **after** candidate retrieval and **before** final ranking (e.g., capping `sadness <= 0.55` or penalizing tracks above threshold, rather than discarding every melancholic song).

### Track Identification Safety

Matching order: local catalogue → MusicBrainz recording search → Spotify `GET /search` (limit ≤ 10 in Development Mode). Title normalization strips `(Remastered)`, `(Live)`, `(Acoustic)`, `(Remix)`, etc. into explicit variant tags. When confidence falls below threshold or multiple recordings tie, the API returns candidate choices to the visitor instead of silently choosing one.

### Diversity & Sequencing

- **Diversity:** max 1 track per primary artist (2 only if catalogue pool is small), ISRC/recording deduplication, cosine-distance floor between adjacent pairs to avoid near-duplicates, controlled discovery slot ratio.
- **Sequencing:** greedy nearest-path ordering anchored to the reference track (or target mood arc under Saarikallio's mood-regulation mode), minimizing abrupt jumps in `valence`, `arousal`, `tempo`, and vocal/instrumental character while separating similar timbres and artists.

## 6. Privacy Architecture

- No visitor accounts, authentication, cookies, analytics scripts, or third-party ad trackers.
- No collection of names, emails, phone numbers, or visitor Spotify tokens.
- Raw visitor text exists only in request memory during `/api/discover` execution and is never persisted to PostgreSQL, logs, or error reporting payloads.
- `recommendation_runs` stores only aggregate non-identifying metrics (provider used, fallback triggered, latency ms, candidate count, playlist-creation status, algorithm version, timestamp).
- **Disclosure requirement:** Hosting platforms (Cloudflare/Vercel) and external AI providers (Gemini/Groq/OpenRouter) process technical request metadata (such as IP addresses in server logs or prompts sent to AI APIs). The UI must state this clearly and never claim absolute anonymity.

## 7. Frontend Design Direction

Per project goals and `design-taste-frontend` (tasteskill 2.5.1):

- Editorial, warm, atmospheric, music-focused aesthetic — not a generic SaaS dashboard or purple/AI-gradient template.
- Homepage communicates purpose within five seconds with a single primary discovery input, restrained mood prompts, and one clear primary action.
- Album artwork and generous whitespace carry the visual weight.
- Results screen presents the emotional journey, sequenced tracklist, verified Spotify links, and honest playlist-creation status.
- Mobile-first responsive layout verified across `1440`, `1024`, `820`, `768`, `390`, and `320` widths.
- Phase 2 will arm `design-taste-frontend`'s `gate.mjs`, run its deal/system tokens, and pass `copy-lint.mjs`, `consistency.mjs`, `check.mjs`, and `perf.mjs`.
