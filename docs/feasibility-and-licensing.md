# Feasibility, API Quotas, and Licensing Review

> Verified against official provider documentation and public announcements as of **December 2026**. Free-tier limits, model rosters, and terms change frequently; re-verify live dashboard quotas before production deployment.

## 1. Executive Blockers & High-Impact Findings

Four verified constraints materially shape the build:

1. **Spotify Web API lockdowns (Nov 2024 & Feb 2026):**
   - `GET /v1/audio-features`, `GET /v1/audio-analysis`, `GET /v1/recommendations`, and `GET /v1/artists/{id}/related-artists` return `403 Forbidden` for new/Development Mode apps.
   - `POST /v1/users/{user_id}/playlists` was removed in February 2026. Playlist creation must use `POST /v1/me/playlists` and item insertion must use `POST /v1/playlists/{playlist_id}/items` (with `playlist-modify-public` or `playlist-modify-private` scope).
   - Development Mode requires the app owner to hold an **active Spotify Premium subscription** and caps authorized users at **5** (sufficient for a single application-controlled account, though **Extended Quota Mode** requires a registered business entity and ~250k MAU).
   - `GET /v1/search` maximum `limit` in Development Mode was reduced from 50 to **10** (default **5**).
   - **Action:** Treat playlist creation as a best-effort integration behind a live smoke test in Phase 6; always support returning verified individual Spotify track links as the primary safe fallback. Verify Spotify Developer Policy compliance for creating playlists on one shared app account for arbitrary anonymous visitors before public launch.
2. **Audio analysis & dataset licensing for commercial use:**
   - **Essentia** is **AGPLv3** (network use triggers copyleft source-disclosure) and its pre-trained ML models are **CC BY-NC-SA 4.0**. Commercial closed-source use requires a paid license from MTG/UPF.
   - **openSMILE** open-source release is restricted to private/academic/educational use. Commercial use requires a license from audEERING GmbH.
   - **DEAM dataset** is **CC BY-NC** (non-commercial research/benchmarking only) and uses third-party audio excerpts.
   - **Action:** Use Essentia/openSMILE/DEAM strictly in offline, non-commercial research/benchmarking mode *unless* commercial licenses are acquired. For a commercial-safe production pipeline, default to permissive alternatives: **`librosa` (ISC)** + NumPy/SciPy/scikit-learn (BSD), **OpenL3** (permissive code, **CC BY 4.0** weights), and **AcousticBrainz** archived descriptors (**CC0**, noting active collection ended in 2022).
3. **Gemini Free Tier privacy & training terms:**
   - On the Google AI Studio **Free Tier**, prompts and responses **may be used to train/improve Google products** and may be reviewed by humans.
   - On the **Paid Tier** (billing linked), data is not used for training.
   - **Action:** Fine for early prototyping with non-sensitive music descriptions, but add a clear visitor disclosure (*do not enter personal/sensitive text*) and plan a low-cost Paid Tier switch before commercial launch.
4. **Vercel Hobby plan is strictly non-commercial:**
   - Vercel Hobby prohibits commercial, monetized, or business apps.
   - **Action:** Use **Cloudflare Workers / Pages** (via `@opennextjs/cloudflare` with `nodejs_compat`) for commercial-safe $0 hosting (noting the 10 ms free-tier CPU limit per invocation — keep heavy work out of request CPU), *or* upgrade to Vercel Pro ($20/dev/mo) if native Node.js compatibility is required.

---

## 2. API & Platform Matrix

| Service | Free Tier / Quotas (2026) | Commercial Use Allowed? | Data / Privacy / Key Caveats |
|---|---|---|---|
| **Google Gemini API** (`ai.google.dev`) | Free tier ($0) on Flash / Flash-Lite variants; RPM/TPM/RPD enforced per project (typically ~5–15 RPM on free Flash tiers; check AI Studio dashboard) | Prototyping OK; caution for production | Free tier **may use prompts for training & human review**. Paid tier disables training. Flagship models may be paid-only. |
| **Groq API** (`console.groq.com`) | Free tier ($0), org-level limits across RPM/RPD/TPM/TPD (e.g., ~10–30 RPM, 100–1,000 RPD, 8K TPM, 200K TPD on current open models like `gpt-oss-*`, `qwen3*`). Legacy Llama free models largely rotated out. | Verify current Groq TOS | Model roster rotates; never hardcode model IDs. Cached prompt tokens help conserve quotas. |
| **OpenRouter** (`openrouter.ai`) | `:free` models & `openrouter/free` router: **20 RPM**, **50 RPD** default (<$10 lifetime credits), **1,000 RPD** once ≥$10 lifetime credits purchased. Resets 00:00 UTC. | Depends on upstream model provider | Request-count capped (not token-capped). Upstream `429` errors common even below account limits. Models rotate frequently. |
| **Spotify Web API** | Dev Mode: Premium required for app owner, max 5 authorized users, `GET /search` limit max 10 | Extended Quota requires registered business + launch + ~250k MAU | No `audio-features`, `audio-analysis`, `recommendations`, or `related-artists`. `POST /users/{id}/playlists` removed Feb 2026; use `POST /me/playlists` & `POST /playlists/{id}/items`. Test live for `403` in Dev Mode. |
| **MusicBrainz API** | Free, strict **1 req/s per IP**; mandatory descriptive `User-Agent` with contact info | Core data is **CC0**; supplementary tags/annotations are **CC BY-NC-SA 3.0**. Public API expects non-commercial use or commercial support tier / local mirror. | Must throttle strictly and cache responses locally in PostgreSQL. |
| **ListenBrainz API** | Free, open access (rate-limit politely with `User-Agent`) | User listens **CC0**; MetaBrainz requests financial support from commercial users | Strong CC0 alternative to Last.fm for similar-tracks/similar-recordings enrichment. |
| **Last.fm API** | No hard numeric RPS cap; "excessive use" throttling; never call directly per page load | **No by default.** Free terms strictly non-commercial; commercial/research use requires written consent (`partners@last.fm`). | Keep behind feature flag and disable in commercial builds unless agreement is obtained. |
| **Neon PostgreSQL** | $0/mo, up to 100 projects, **1 GB storage/project**, **100 CU-hrs/mo**, autoscale up to 2 CU, scale-to-zero after 5 min, **5 GB egress/mo**, 10 branches | Yes (subject to limits) | `pgvector` included natively on Free tier (HNSW & IVFFlat). Watch 1 GB storage limit as vector count grows. |
| **Cloudflare Workers / Pages** | $0/mo, unlimited bandwidth (fair use), **100k req/day**, **10 ms CPU/invocation**, 3,000 build min/mo (Workers) | **Yes** | Requires `@opennextjs/cloudflare` adapter and `nodejs_compat`; test Node.js driver compatibility with Neon HTTP/serverless driver (`@neondatabase/serverless`). |
| **Vercel Hobby** | $0/mo, 100 GB bandwidth, 1M CDN req/mo, 4 active CPU hrs/mo | **No** (personal/non-commercial only) | Best DX for Next.js, but requires Pro ($20/dev/mo) for commercial deployment. |

---

## 3. Audio Analysis, Models, and Dataset Licensing Matrix

| Asset | License | Commercial Use | Recommended Usage |
|---|---|---|---|
| **Essentia** (library) | AGPLv3 / paid commercial license (MTG/UPF) | **Only with commercial license** (else must open-source network app) | Offline research prototype only, unless commercial license bought |
| **Essentia pre-trained models** | CC BY-NC-SA 4.0 / commercial | **No** without proprietary license | Research benchmarking only |
| **openSMILE** | Academic/research open-source / paid commercial (audEERING) | **No** without commercial license | Research benchmarking only |
| **DEAM dataset** | CC BY-NC (non-commercial) | **No** | Offline emotion-model benchmarking only; never distribute or train commercial weights on it without legal review |
| **`librosa`** | **ISC** (MIT/BSD equivalent) | **Yes** | **Primary commercial-safe MIR feature extractor** (tempo, spectral, chroma, MFCC, RMS, onset) |
| **NumPy / SciPy / scikit-learn** | **BSD** | **Yes** | Feature normalization, clustering, evaluation baselines |
| **OpenL3** | Permissive code / **CC BY 4.0** weights | **Yes** (with attribution) | Optional deep audio embedding extractor |
| **AcousticBrainz dump** | **CC0** (public domain) | **Yes** (collection stopped 2022) | Bootstrap historical acoustic descriptors mapped by MBID |
| **Copyrighted audio (Spotify / YouTube)** | Copyrighted / TOS-prohibited | **No** | **Never download or extract audio from Spotify or streaming services.** Analyze only licensed/open audio. |

---

## 4. Recommended Licensing Path

- **Development / non-commercial research:** Safe to benchmark with DEAM, Essentia, and openSMILE offline in `services/music-engine/` (kept strictly isolated from the web app). Keep Last.fm disabled or strictly non-commercial.
- **Public / commercial-ready production:**
  1. Web app hosting: Cloudflare Workers (`@opennextjs/cloudflare`) + Neon Postgres Free tier.
  2. Metadata & graph: MusicBrainz Core (`CC0`, cached locally; support MetaBrainz if commercialized) + ListenBrainz (`CC0`) + Spotify catalog search/links.
  3. Audio pipeline: `librosa` (`ISC`) + OpenL3 (`CC BY 4.0`) + licensed/open audio catalogue + human-labeled calibration subset.
  4. AI provider: Gemini Flash (Paid tier when launching commercially so visitor inputs are not trained on) + Groq fallback + optional OpenRouter free router.
  5. Keep `model_versions` provenance on every feature row so any non-commercial research model output can be quarantined or replaced without schema changes.

---

## 5. Open Decisions Required Before Phase 6 / Production

1. **Non-commercial research vs. commercial product?** Determines whether Essentia/openSMILE/DEAM, Vercel Hobby, Gemini Free Tier, and Last.fm are legally usable.
2. **Spotify Premium app account:** Confirm the single application-controlled account has active Spotify Premium and test `POST /me/playlists` + `POST /playlists/{id}/items` against Development Mode before committing to automatic playlist creation in UI copy.
3. **Catalogue source (500–1,000 tracks):** Confirm which licensed/open audio sources (e.g., CC-licensed releases, Jamendo/FMA where terms permit, or metadata-only with curated/human-annotated features) seed the initial production catalogue.
