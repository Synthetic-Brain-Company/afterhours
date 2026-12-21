# Afterhours Weekly Intelligence Dataset Schema (`v1.0`)

This document describes the anonymized dataset exported from `/api/admin/export` in **JSON**, **JSONL**, and **CSV** formats for weekly recommendation evaluation.

## Security & Privacy Guarantees

- Exports are restricted exclusively to verified administrators listed in `ADMIN_EMAILS` via Neon Managed Better Auth.
- Every export event is recorded in `admin_audit_logs`.
- Exports **never** include IP addresses, cookies, user IDs, email addresses, browser fingerprints, or Spotify OAuth secrets.
- `redactPii()` replaces residual email addresses, phone numbers, URLs, and `@handles` inside consented prompts and written comments before export.
- `consented_raw_prompt` and `parsed_clauses.positive_text` / `negative_text` appear **only** when `prompt_consented === true` and within the configured `PROMPT_RETENTION_DAYS` window (`30` days default).

## Manifest Format

Every export begins with (JSONL / CSV `# manifest=...`) or contains (JSON `.manifest`) the following object:

| Field | Type | Description |
| --- | --- | --- |
| `schema_version` | `string` | Dataset schema identifier (`"1.0"`). |
| `export_date` | `string` | ISO-8601 UTC export timestamp. |
| `date_range` | `{ from, to }` | Inclusive ISO-8601 date boundaries. |
| `run_count` | `number` | Number of recommendation runs exported (max `2500` per file). |
| `feedback_count` | `number` | Runs that include visitor feedback (`thumbs`, `rating`, or `comment`). |
| `algorithm_versions` | `string[]` | Distinct `algorithm_version` values observed in the window. |
| `model_versions` | `string[]` | Distinct browser AI models/backends observed in the window. |
| `missing_data_summary` | `object` | Counts of `runs_without_trace`, `runs_without_prompt_consent`, `runs_without_feedback`, `tracks_missing_isrc`. |

## Per-Run Record (`ExportRunRecord`)

| Field | Description |
| --- | --- |
| `run_id` | Random UUID for the run (`recommendation_runs.id`). |
| `timestamp` | ISO-8601 run timestamp. |
| `status` | `completed`, `partial`, `failed`, or `processing`. |
| `algorithm_version` / `catalogue_version` | Engine algorithm & catalogue identifiers (e.g. `hybrid-v2-calibrated`, `two-layer-v1`). |
| `ai_provider` / `model_name` / `model_version` / `inference_backend` | Browser inference identity (`webgpu`, `wasm`, `rules`) and whether deterministic fallback triggered. |
| `listening_mode` / `mood_regulation_mode` | `reference` \| `mood` \| `hybrid` and `match` \| `maintain` \| `change` \| `process`. |
| `reference_resolved` | Whether a requested seed track resolved cleanly. |
| `latency_ms` / `candidate_count` / `result_count` | End-to-end processing timing and candidate counts. |
| `playlist_status` | `created`, `fallback_links`, `disabled`, or `error`. |
| `request` | Structured preference request (`requested_genres`, `requested_languages`, `requested_countries`, `requested_era`, `hard_constraints`, `positive_preferences`, `consented_raw_prompt`). |
| `browser_ai_diagnostics` | Timing (`init_time_ms`, `inference_time_ms`), `semantic_scores`, `keyword_scores`, `blended_scores`, `negative_constraint_detection`, `fallback_status`, errors. |
| `engine_input` | Query vectors (`11d` emotion, `16d` musical), `retrieval_strategy`, `channel_counts`, `reference_resolution`, `missing_feature_stats`. |
| `candidates_summary` | Per-candidate retrieval channel, `initial_rank`, `reranked_rank`, `final_position`, similarity breakdown, `hard_constraint_passed`, `rejection_reason`, `diversity_decision`, `sequencing_decision`. |
| `final_recommendations` | Immutable ordered snapshot returned to the visitor (title, artist, year, tempo, score, confidence, `selection_reason`, `transition_note`). |
| `feedback` | `{ thumbs, rating, comment, submitted_at }` or `null`. |

## Format Notes

- **JSON:** Single `{ manifest, runs }` document. Best for Python/TypeScript notebooks or small batches.
- **JSONL:** Line 1 is `{ "type": "manifest", ... }`; each subsequent line is `{ "type": "run", ... }`. Best for streaming or chunked LLM analysis.
- **CSV:** Line 1 is a `# manifest={...}` comment, followed by normalized CSV columns including `thumbs`, `rating`, `comment`, and `final_tracks_summary`.
