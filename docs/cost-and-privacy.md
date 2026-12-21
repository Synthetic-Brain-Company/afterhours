# Cost Model and Privacy Audit

## 1. Monthly Operating Cost Target (Non-Commercial / Early Build)

| Layer | Provider / Tier | Current Cost | Upgrade Trigger / Limit |
|---|---|---|---|
| **Web + API hosting** | Vercel Hobby | **$0 / mo** | Strictly non-commercial. Upgrade to Vercel Pro ($20/dev/mo) or move to Cloudflare Workers if commercialized. |
| **Database + `pgvector`** | Neon Free Tier | **$0 / mo** | 1 GB storage, 100 CU-hrs/mo, 5 GB egress/mo, scale-to-zero after 5 min. 1,000 tracks ≈ 10–18 MB. |
| **Primary LLM** | Google Gemini Flash Free Tier | **$0 / mo** | Per-project RPM/TPM/RPD caps. Move to Paid Tier before handling commercial/sensitive traffic (disables training). |
| **Fallback LLM** | Groq Free Tier | **$0 / mo** | Org-level RPM/RPD/TPM/TPD caps; triggered only on primary failure/429. |
| **Optional LLM** | OpenRouter `:free` | **$0 / mo** | 20 RPM, 50 RPD default (1,000 RPD after $10 lifetime top-up). Paid models blocked in code by default. |
| **Audio processing** | Offline local Python (`librosa` ISC) | **$0 / mo** | No always-running GPU server. Batch offline runs only. |
| **Spotify Web API** | Disabled (no Premium account) | **$0 / mo** | Dev Mode requires an active Spotify Premium subscription on the app-owner account. |
| **DNS / CDN** | Vercel default edge | **$0 / mo** | Optional Cloudflare DNS free tier if custom domain added. |

**Hard cost guardrails implemented in code:**
- `OpenRouterProvider` throws `PaidModelBlockedError` if a configured model does not end in `:free` (and is not `openrouter/free`), unless `AI_ALLOW_PAID_OPENROUTER=true`.
- Prompt input capped at `500` characters (`MAX_PROMPT_LENGTH`).
- `maxOutputTokens` capped at `700` per extraction call.
- Request timeout `8,000 ms`, max `1` retry on transient `5xx`/network errors only, zero infinite retry loops.
- Per-IP sliding-window rate limit (`15 req / 60s`) on `POST /api/discover`.

## 2. Privacy Audit Checklist

Verified via [privacy.test.mjs](file:///c:/Users/mridu/Downloads/afterhours/apps/web/tests/privacy.test.mjs) and [smoke-live.mjs](file:///c:/Users/mridu/Downloads/afterhours/apps/web/tests/smoke-live.mjs):

- **No visitor accounts / registration / authentication:** Confirmed.
- **No visitor Spotify login or credentials:** Confirmed.
- **No emails, names, or phone numbers collected:** Confirmed.
- **No cookies emitted (`Set-Cookie` absent):** Confirmed on `/`, `/how-it-works`, `/results`, `/api/health`, `/api/discover`.
- **No analytics, ad trackers, or third-party tracking scripts:** Confirmed by automated source scan.
- **No raw visitor prompt persistence or logging:** `recommendation_runs` stores only `ai_provider`, `ai_model`, `fallback_triggered`, `algorithm_version`, `mood_regulation_mode`, `reference_resolved`, `candidate_count`, `result_count`, `playlist_status`, `latency_ms`, and `created_at`. `POST /api/discover` contains zero `console.log`/`console.info` calls and returns `Cache-Control: no-store`.
- **Browser draft storage:** Only ephemeral `sessionStorage` (tab-scoped, cleared on tab close or via the one-click `Clear session` button on `/results`).
- **Hardened HTTP headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- **No fabricated Spotify track/playlist URLs:** Verified by automated test; unconfigured/error paths return `https://open.spotify.com/search/...` only.

## 3. Honest Disclosure (Not Absolute Anonymity)

Hosting infrastructure (Vercel) and upstream AI providers (Gemini, Groq, OpenRouter) process standard technical metadata such as IP addresses in server logs and the prompt text submitted for extraction. On the Gemini Free Tier, Google may use submitted prompts to improve its models and for human review. Visitors are reminded on `/how-it-works#privacy` not to enter personal or sensitive information.
