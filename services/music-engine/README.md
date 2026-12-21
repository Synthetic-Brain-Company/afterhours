# Music Engine (Phase 4)

Offline Python audio-analysis, emotion prediction, embedding extraction, and catalogue import pipeline. Kept strictly separate from the user-facing Next.js request path.

Planned modules:
- `analysis/` — Audio descriptor extraction (`librosa` ISC default; Essentia/openSMILE isolated for non-commercial benchmarking)
- `emotion/` — GEMS-9 and Circumplex valence/arousal models (DEAM research benchmark)
- `embeddings/` — OpenL3 / audio embedding extraction and normalization
- `scripts/` — Catalogue import and validation into Neon PostgreSQL
