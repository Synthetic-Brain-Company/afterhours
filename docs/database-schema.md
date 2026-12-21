# Database Schema — Neon PostgreSQL + Drizzle ORM + `pgvector`

> **Phase 1 deliverable.** Defines the relational schema, vector indexing strategy, provenance model, and privacy constraints before writing migrations.

## 1. Design Principles

- **Zero visitor data:** No user accounts, emails, IPs, cookies, raw prompts, or listening histories stored anywhere in PostgreSQL.
- **Feature provenance:** Every machine-predicted or human-labeled feature row references a `model_versions` record, carries a `source`, `confidence`, `label_status` (`human` | `machine` | `hybrid`), and `computed_at` timestamp.
- **Storage efficiency for Neon Free Tier (1 GB):** Separate heavy embeddings and avoid duplicating metadata across tracks; initial 500–1,000 tracks + HNSW indexes consume <20 MB.
- **Commercial-licensing hygiene:** `model_versions.license_scope` (`commercial_ok` | `non_commercial_only`) lets production queries filter out research-only predictions cleanly.

## 2. Tables Overview

```text
artists ──< albums ──< tracks ──< song_features >── model_versions
                         │
                         └──< song_tags

external_metadata_cache   (keyed by provider + normalized external ID, TTL-bound)
recommendation_runs       (aggregate operational metrics only; zero PII / raw prompts)
```

## 3. Table Specifications

### `artists`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` PK | Default `gen_random_uuid()` |
| `name` | `text` NOT NULL | Canonical display name |
| `normalized_name` | `text` NOT NULL | Lowercased, accent-folded lookup index |
| `musicbrainz_artist_id` | `uuid` UNIQUE NULL | MBID |
| `spotify_artist_id` | `text` UNIQUE NULL | Spotify ID |
| `country` | `text` NULL | ISO 3166-1 alpha-2 |
| `created_at` | `timestamptz` NOT NULL | Default `now()` |
| `updated_at` | `timestamptz` NOT NULL | Default `now()` |

### `albums`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` PK | |
| `title` | `text` NOT NULL | |
| `artist_id` | `uuid` FK → `artists.id` | Primary album artist |
| `release_year` | `smallint` NULL | Used for era/nostalgia modeling |
| `artwork_url` | `text` NULL | Verified provider URL only |
| `musicbrainz_release_id` | `uuid` UNIQUE NULL | MBID |
| `spotify_album_id` | `text` UNIQUE NULL | |
| `created_at` | `timestamptz` NOT NULL | |

### `tracks`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` PK | |
| `title` | `text` NOT NULL | Canonical title |
| `normalized_title` | `text` NOT NULL | Stripped of remaster/live suffixes for dedup |
| `version_tag` | `text` NOT NULL | `original`, `acoustic`, `live`, `remix`, `remaster`, `cover`, `unknown` |
| `artist_id` | `uuid` FK → `artists.id` | Primary artist |
| `album_id` | `uuid` FK → `albums.id` NULL | |
| `isrc` | `text` UNIQUE NULL | International Standard Recording Code |
| `musicbrainz_recording_id` | `uuid` UNIQUE NULL | MBID |
| `spotify_track_id` | `text` UNIQUE NULL | Verified Spotify ID |
| `spotify_url` | `text` NULL | Verified `open.spotify.com/track/...` URL |
| `duration_ms` | `integer` NULL | |
| `release_year` | `smallint` NULL | Track-level release year |
| `language` | `text` NULL | ISO 639-1 |
| `is_catalogue_active` | `boolean` NOT NULL | Default `true`; excludes incomplete/unlicensed rows |
| `data_license` | `text` NOT NULL | e.g., `cc0`, `cc-by-4.0`, `dev-seed`, `metadata-only` |
| `created_at` | `timestamptz` NOT NULL | |
| `updated_at` | `timestamptz` NOT NULL | |

Indexes: `normalized_title`, `artist_id`, `spotify_track_id`, `musicbrainz_recording_id`, `isrc`.

### `model_versions`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` PK | |
| `name` | `text` NOT NULL | e.g., `librosa-mir-v1`, `gems-logreg-v1`, `human-annotation-v1` |
| `version` | `text` NOT NULL | Semver |
| `kind` | `text` NOT NULL | `audio_features`, `emotion_model`, `embedding_model`, `lyric_model`, `human` |
| `license_scope` | `text` NOT NULL | `commercial_ok` \| `non_commercial_only` |
| `notes` | `text` NULL | Training dataset & benchmark metrics |
| `created_at` | `timestamptz` NOT NULL | |

Unique constraint: `(name, version)`.

### `song_features`

Stores normalized scalar attributes **and** fixed-dimension `pgvector` embeddings for fast hybrid retrieval.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` PK | |
| `track_id` | `uuid` FK → `tracks.id` NOT NULL | |
| `model_version_id` | `uuid` FK → `model_versions.id` NOT NULL | Provenance link |
| `source` | `text` NOT NULL | e.g., `librosa`, `acousticbrainz-cc0`, `human`, `essentia-research` |
| `label_status` | `text` NOT NULL | `human` \| `machine` \| `hybrid` |
| `confidence` | `real` NOT NULL | `0.0–1.0` |
| **Musical scalars** | | |
| `tempo_bpm` | `real` NULL | |
| `energy` | `real` NULL | `0.0–1.0` |
| `acousticness` | `real` NULL | `0.0–1.0` |
| `instrumentalness` | `real` NULL | `0.0–1.0` |
| `danceability` | `real` NULL | `0.0–1.0` |
| `loudness_db` | `real` NULL | |
| `rhythmic_regularity` | `real` NULL | `0.0–1.0` |
| `musical_complexity` | `real` NULL | `0.0–1.0` |
| `vocal_intimacy` | `real` NULL | `0.0–1.0` |
| `timbre_brightness` | `real` NULL | `0.0–1.0` |
| `instrumentation_json` | `jsonb` NULL | Structured instrument presence probabilities |
| **MUSIC Model scalars (Rentfrow et al., 2011)** | | |
| `music_mellow` | `real` NULL | `0.0–1.0` |
| `music_unpretentious` | `real` NULL | `0.0–1.0` |
| `music_sophisticated` | `real` NULL | `0.0–1.0` |
| `music_intense` | `real` NULL | `0.0–1.0` |
| `music_contemporary` | `real` NULL | `0.0–1.0` |
| **Circumplex & GEMS-9 scalars (expressed emotion)** | | |
| `valence` | `real` NULL | `0.0–1.0` (Russell 1980) |
| `arousal` | `real` NULL | `0.0–1.0` (Russell 1980) |
| `gems_wonder` | `real` NULL | `0.0–1.0` |
| `gems_transcendence` | `real` NULL | `0.0–1.0` |
| `gems_tenderness` | `real` NULL | `0.0–1.0` |
| `gems_nostalgia` | `real` NULL | `0.0–1.0` |
| `gems_peacefulness` | `real` NULL | `0.0–1.0` |
| `gems_power` | `real` NULL | `0.0–1.0` |
| `gems_joyful_activation` | `real` NULL | `0.0–1.0` |
| `gems_tension` | `real` NULL | `0.0–1.0` |
| `gems_sadness` | `real` NULL | `0.0–1.0` |
| **Vector embeddings (`pgvector`)** | | |
| `emotion_vector` | `vector(11)` NULL | `[valence, arousal, 9 GEMS dimensions]` |
| `musical_vector` | `vector(16)` NULL | Normalized acoustic, rhythm, MUSIC-5, timbre descriptors |
| `audio_embedding` | `vector(512)` NULL | Optional OpenL3 / audio encoder embedding (CC BY 4.0) |
| `lyrical_vector` | `vector(384)` NULL | Optional lightweight lyrical theme embedding (nullable) |
| `computed_at` | `timestamptz` NOT NULL | Default `now()` |

Unique constraint: `(track_id, model_version_id)`.

**Indexes:**
- `HNSW` cosine index (`vector_cosine_ops`) on `emotion_vector` and `musical_vector`.
- `HNSW` cosine index on `audio_embedding` and `lyrical_vector` (created once populated; partial `WHERE ... IS NOT NULL`).
- B-tree indexes on `(gems_sadness)`, `(valence, arousal)`, `(tempo_bpm)` for fast negative-constraint filtering.

### `song_tags`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` PK | |
| `track_id` | `uuid` FK → `tracks.id` NOT NULL | |
| `tag` | `text` NOT NULL | Normalized lowercase tag |
| `category` | `text` NOT NULL | `genre` \| `mood` \| `instrument` \| `era` \| `production` |
| `weight` | `real` NOT NULL | `0.0–1.0` |
| `source` | `text` NOT NULL | `musicbrainz`, `listenbrainz`, `human`, `lastfm-nc` |
| `license_scope` | `text` NOT NULL | `commercial_ok` \| `non_commercial_only` |

Unique constraint: `(track_id, tag, category, source)`.

### `external_metadata_cache`

| Column | Type | Notes |
|---|---|---|
| `cache_key` | `text` PK | e.g., `musicbrainz:recording:long-blue-light:leif-vollebekk` |
| `provider` | `text` NOT NULL | `musicbrainz` \| `listenbrainz` \| `spotify` \| `lastfm` |
| `payload` | `jsonb` NOT NULL | Sanitized metadata payload (no visitor data) |
| `expires_at` | `timestamptz` NOT NULL | TTL (e.g., 7–30 days) |
| `created_at` | `timestamptz` NOT NULL | |

### `recommendation_runs`

Strictly non-identifying operational telemetry. **No raw visitor text, no IP address, no session ID, no cookie ID, no user agent.**

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` PK | |
| `ai_provider` | `text` NULL | `gemini` \| `groq` \| `openrouter` \| `none` |
| `ai_model` | `text` NULL | Configured model identifier |
| `fallback_triggered` | `boolean` NOT NULL | Default `false` |
| `algorithm_version` | `text` NOT NULL | e.g., `hybrid-v1` |
| `mood_regulation_mode` | `text` NULL | `match` \| `change` \| `maintain` \| `process` |
| `reference_resolved` | `boolean` NOT NULL | |
| `candidate_count` | `integer` NOT NULL | |
| `result_count` | `integer` NOT NULL | |
| `playlist_status` | `text` NOT NULL | `created` \| `fallback_links` \| `disabled` \| `error` |
| `latency_ms` | `integer` NOT NULL | Total server latency |
| `created_at` | `timestamptz` NOT NULL | |

## 4. Storage Estimate (Neon Free Tier = 1 GB)

| Catalogue Size | Approx. Rows (`tracks` + `song_features`) | Est. Storage incl. HNSW |
|---|---|---|
| 1,000 tracks (Phase 4 target) | ~2,000 | ~10–18 MB |
| 10,000 tracks | ~20,000 | ~90–160 MB |
| 50,000 tracks | ~100,000 | ~450–750 MB (approaches Free tier cap) |

## 5. Neon Setup Notes

- Run `CREATE EXTENSION IF NOT EXISTS vector;` in migration `0001_init.sql`.
- Use `@neondatabase/serverless` HTTP/WebSocket driver inside Next.js Route Handlers so Cloudflare Workers deployment works cleanly without persistent TCP sockets.
- Keep `drizzle-kit` migrations under `database/migrations/` and run schema tests on a dedicated Neon branch before applying to `main`.
