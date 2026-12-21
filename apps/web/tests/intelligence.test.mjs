import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');
const sharedIndex = path.resolve(webRoot, '../../packages/shared/src/index.ts');
const zodUrl = import.meta.resolve('zod');
const neonUrl = import.meta.resolve('@neondatabase/serverless');

function resolveTs(absPath) {
  return absPath.endsWith('.ts') ? absPath : `${absPath}.ts`;
}

function transpileToDataUrl(absPath, cache = new Map()) {
  if (cache.has(absPath)) return cache.get(absPath);

  const source = readFileSync(absPath, 'utf8');
  let js = ts.transpileModule(source, {
    fileName: absPath,
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
    },
  }).outputText;

  const nextServerStub = `data:text/javascript;base64,${Buffer.from(
    `export class NextResponse { static json(b, init) { return { status: init?.status ?? 200, body: b, headers: new Map(Object.entries(init?.headers ?? {})) }; } }`
  ).toString('base64')}`;

  const authServerStub = `data:text/javascript;base64,${Buffer.from(
    `export async function getVerifiedUser() { return null; }`
  ).toString('base64')}`;

  js = js.replace(/(from\s+['"])([^'"]+)(['"])/g, (full, pre, spec, post) => {
    if (spec === 'zod') return `${pre}${zodUrl}${post}`;
    if (spec === '@neondatabase/serverless') return `${pre}${neonUrl}${post}`;
    if (spec === 'next/server') return `${pre}${nextServerStub}${post}`;
    if (spec === './server' && absPath.endsWith(`auth${path.sep}admin.ts`)) return `${pre}${authServerStub}${post}`;
    if (spec === '@afterhours/shared') return `${pre}${transpileToDataUrl(sharedIndex, cache)}${post}`;
    if (spec.startsWith('@/')) {
      return `${pre}${transpileToDataUrl(resolveTs(path.join(webRoot, spec.slice(2))), cache)}${post}`;
    }
    if (spec.startsWith('.')) {
      return `${pre}${transpileToDataUrl(resolveTs(path.resolve(path.dirname(absPath), spec)), cache)}${post}`;
    }
    return full;
  });

  const url = `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`;
  cache.set(absPath, url);
  return url;
}

const cache = new Map();
const adminMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/auth/admin.ts'), cache));
const feedbackTokenMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/telemetry/feedback-token.ts'), cache));
const redactMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/telemetry/redact.ts'), cache));
const runsMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/telemetry/runs.ts'), cache));
const exportMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/telemetry/export.ts'), cache));
const factoryMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/browser-ai/factory.ts'), cache));
const rulesMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/browser-ai/rules-provider.ts'), cache));
const vectorsMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/recommendation/vectors.ts'), cache));
const rankMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/recommendation/rank.ts'), cache));
const divMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/recommendation/diversity.ts'), cache));
const feedbackRouteSrc = readFileSync(path.join(webRoot, 'app/api/feedback/route.ts'), 'utf8');

function walkFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walkFiles(full));
    else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) out.push(full);
  }
  return out;
}

// 1. Admin auth, allowlist, email verification & direct API protection
test('admin allowlist normalizes emails and requires verified session + allowlist membership', async () => {
  const list = adminMod.parseAdminAllowlist('  MRIDU@IndexDaily.in , second@example.com  ');
  assert.deepEqual(list, ['mridu@indexdaily.in', 'second@example.com']);
  assert.equal(adminMod.isEmailInAllowlist('Mridu@indexdaily.in ', list), true);
  assert.equal(adminMod.isEmailInAllowlist('visitor@gmail.com', list), false);

  const unauth = await adminMod.requireAdminUser({
    getUser: async () => null,
    allowlistRaw: 'mridu@indexdaily.in',
  });
  assert.equal(unauth.ok, false);
  assert.equal(unauth.status, 401);
  assert.equal(unauth.reason, 'unauthenticated');

  const unverified = await adminMod.requireAdminUser({
    getUser: async () => ({
      id: '11111111-1111-1111-1111-111111111111',
      email: 'mridu@indexdaily.in',
      name: 'Mridu',
      emailVerified: false,
      image: null,
    }),
    allowlistRaw: 'mridu@indexdaily.in',
  });
  assert.equal(unverified.ok, false);
  assert.equal(unverified.status, 403);
  assert.equal(unverified.reason, 'email_unverified');

  const nonAdmin = await adminMod.requireAdminUser({
    getUser: async () => ({
      id: '22222222-2222-2222-2222-222222222222',
      email: 'someone@example.com',
      name: 'Visitor',
      emailVerified: true,
      image: null,
    }),
    allowlistRaw: 'mridu@indexdaily.in',
  });
  assert.equal(nonAdmin.ok, false);
  assert.equal(nonAdmin.status, 403);
  assert.equal(nonAdmin.reason, 'forbidden');

  const validAdmin = await adminMod.requireAdminUser({
    getUser: async () => ({
      id: '62b79a22-4c90-4a2e-94e7-53ae3882846d',
      email: 'Mridu@IndexDaily.in',
      name: 'Mridushyamal',
      emailVerified: true,
      image: null,
    }),
    allowlistRaw: 'mridu@indexdaily.in',
  });
  assert.equal(validAdmin.ok, true);
  assert.equal(validAdmin.user.email, 'Mridu@IndexDaily.in');
});

test('every /api/admin route enforces requireAdminApi and Cache-Control no-store', () => {
  const adminApiRoutes = walkFiles(path.join(webRoot, 'app/api/admin'));
  assert.ok(adminApiRoutes.length >= 6);
  for (const file of adminApiRoutes) {
    const src = readFileSync(file, 'utf8');
    assert.match(src, /requireAdminApi/, `${path.basename(file)} must call requireAdminApi`);
    assert.match(src, /Cache-Control.*no-store/, `${path.basename(file)} must send Cache-Control: no-store`);
  }

  // Public /api/discover must strip trace before returning JSON to visitor browser.
  const discoverSrc = readFileSync(path.join(webRoot, 'app/api/discover/route.ts'), 'utf8');
  assert.match(discoverSrc, /trace:\s*engineTrace,\s*\.\.\.restRecs/, 'discover route must strip engine trace before public response');
});

// 2. Browser AI diagnostics & consent sanitization
test('analyseWithDiagnosticsInBrowser captures timing, semantic/keyword scores, and fallback diagnostics', async () => {
  const rules = new rulesMod.RuleBasedMusicUnderstandingProvider();
  await rules.initialise();
  const res = await factoryMod.analyseWithDiagnosticsInBrowser(
    'Long Blue Light by Leif Vollebekk, nostalgic and dreamy without depressing sadness',
    { provider: rules }
  );
  assert.equal(res.diagnostic.trace_schema_version, '1.0');
  assert.equal(res.diagnostic.inference_backend, 'rules');
  assert.equal(res.diagnostic.parsed_clauses.has_reference_song, true);
  assert.equal(res.diagnostic.parsed_clauses.has_negation, true);
  assert.ok(res.diagnostic.keyword_scores.nostalgia > 0.7);
  assert.equal(res.diagnostic.negative_constraint_detection.avoid_excessive_sadness, true);

  // Without consent, raw text clauses are stripped before persistence.
  const stripped = runsMod.sanitizeDiagnosticForStorage(res.diagnostic, false);
  assert.equal(stripped.parsed_clauses.positive_text, undefined);
  assert.equal(stripped.parsed_clauses.negative_text, undefined);

  // With consent, PII is redacted while keeping consented clause text.
  res.diagnostic.parsed_clauses.positive_text = 'song for user@example.com call 555-123-4567';
  const consented = runsMod.sanitizeDiagnosticForStorage(res.diagnostic, true);
  assert.equal(consented.parsed_clauses.positive_text.includes('user@example.com'), false);
  assert.match(consented.parsed_clauses.positive_text, /\[redacted-email\]/);
  assert.match(consented.parsed_clauses.positive_text, /\[redacted-phone\]/);
});

// 3. Candidate trace integrity (constraints + diversity decisions)
test('rankCandidatesWithTrace and diversifyCandidatesWithTrace record passing, rejected, and capacity decisions', () => {
  const makeTrack = (id, artistId, title, sadness, scoreBias) => ({
    id,
    title,
    normalizedTitle: title.toLowerCase(),
    versionTag: 'original',
    artistId,
    artist: `Artist ${artistId}`,
    album: 'Album',
    releaseYear: 2019,
    durationMs: 210000,
    isrc: `ISRC-${id}`,
    spotifyTrackId: null,
    spotifyUrl: null,
    dataLicense: 'cc0-metadata-acousticbrainz',
    source: 'acousticbrainz',
    labelStatus: 'machine',
    confidence: 0.85,
    tempoBpm: 86,
    energy: 0.35 + scoreBias,
    acousticness: 0.8,
    instrumentalness: 0.2,
    danceability: 0.4,
    loudnessDb: -12,
    rhythmicRegularity: 0.5,
    musicalComplexity: 0.5,
    vocalIntimacy: 0.75,
    timbreBrightness: 0.4,
    musicMellow: 0.8,
    musicUnpretentious: 0.6,
    musicSophisticated: 0.6,
    musicIntense: 0.2,
    musicContemporary: 0.4,
    valence: 0.48,
    arousal: 0.34 + scoreBias,
    gems: {
      wonder: 0.7,
      transcendence: 0.5,
      tenderness: 0.75,
      nostalgia: 0.8,
      peacefulness: 0.7,
      power: 0.2,
      joyful_activation: 0.4,
      tension: 0.2,
      sadness,
    },
    emotionVector: [0.48, 0.34, 0.7, 0.5, 0.75, 0.8, 0.7, 0.2, 0.4, 0.2, sadness],
    musicalVector: Array(16).fill(0.5),
    lyricalVector: null,
    tags: [{ tag: 'folk', category: 'genre', weight: 0.8 }],
  });

  const prefs = vectorsMod.buildPreferenceVectors({
    moodTags: ['nostalgia'],
    regulationMode: 'maintain',
    constraints: {
      avoidExcessiveSadness: true,
      avoidHighTempoPeaks: false,
      instrumentalFriendly: false,
    },
  });

  const candidates = [
    makeTrack('11111111-1111-1111-1111-111111111111', 'art-1', 'Warm Folk', 0.25, 0),
    makeTrack('22222222-2222-2222-2222-222222222222', 'art-1', 'Second Same Artist', 0.28, 0.05),
    makeTrack('33333333-3333-3333-3333-333333333333', 'art-2', 'Too Bleak', 0.89, 0.1),
  ];

  const { ranked, rejected } = rankMod.rankCandidatesWithTrace({ candidates, preferences: prefs });
  assert.equal(ranked.length, 2);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].track.id, '33333333-3333-3333-3333-333333333333');
  assert.match(rejected[0].rejectionReason, /exceeds_max_sadness/);

  const div = divMod.diversifyCandidatesWithTrace(ranked, { targetCount: 1, maxPerArtist: 1 });
  assert.equal(div.selected.length, 1);
  assert.equal(div.decisions.get(div.selected[0].track.id), 'selected');
  assert.equal(div.decisions.get(ranked[1].track.id), 'not_selected_capacity');
});

// 4. Signed feedback tokens, schema validation & duplicate checks
test('feedback tokens are run-scoped, tamper-proof, and expire cleanly', () => {
  const runId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const secret = 'test-feedback-secret-at-least-32-chars!!';
  const token = feedbackTokenMod.signFeedbackToken(runId, { secret, ttlSeconds: 60, nowMs: 1_000_000 });

  assert.equal(feedbackTokenMod.verifyFeedbackToken(token, runId, { secret, nowMs: 1_030_000 }), true);
  assert.equal(
    feedbackTokenMod.verifyFeedbackToken(token, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', { secret, nowMs: 1_030_000 }),
    false
  );
  assert.equal(feedbackTokenMod.verifyFeedbackToken(`${token}tamper`, runId, { secret, nowMs: 1_030_000 }), false);
  assert.equal(feedbackTokenMod.verifyFeedbackToken(token, runId, { secret, nowMs: 1_070_000 }), false);

  assert.match(feedbackRouteSrc, /min\(1/);
  assert.match(feedbackRouteSrc, /max\(10/);
  assert.match(feedbackRouteSrc, /DUPLICATE_FEEDBACK/);
  assert.match(feedbackRouteSrc, /status:\s*409/);
});

// 5. Redaction, retention config, and export formatting
test('redactPii, export formatters, and retention config handle PII and CSV/JSONL manifests cleanly', () => {
  const dirty = 'Reach me at listener@example.com or +1 415-555-0199 or https://evil.example/track @myhandle';
  const cleaned = redactMod.redactPii(dirty);
  assert.equal(cleaned.redacted, true);
  assert.equal(cleaned.text.includes('listener@example.com'), false);
  assert.equal(cleaned.text.includes('555-0199'), false);
  assert.equal(cleaned.text.includes('evil.example'), false);
  assert.equal(cleaned.text.includes('@myhandle'), false);

  const sampleExport = {
    manifest: {
      schema_version: '1.0',
      export_date: '2026-12-21T00:00:00.000Z',
      date_range: { from: '2026-12-14T00:00:00.000Z', to: '2026-12-21T00:00:00.000Z' },
      run_count: 1,
      feedback_count: 1,
      algorithm_versions: ['hybrid-v2-calibrated'],
      model_versions: ['Xenova/all-MiniLM-L6-v2'],
      missing_data_summary: {
        runs_without_trace: 0,
        runs_without_prompt_consent: 0,
        runs_without_feedback: 0,
        tracks_missing_isrc: 0,
      },
    },
    runs: [
      {
        run_id: '11111111-1111-1111-1111-111111111111',
        timestamp: '2026-12-21T00:00:00.000Z',
        status: 'completed',
        algorithm_version: 'hybrid-v2-calibrated',
        catalogue_version: 'two-layer-v1',
        ai_provider: 'transformers-wasm',
        model_name: 'Xenova/all-MiniLM-L6-v2',
        model_version: 'q8-v1',
        inference_backend: 'wasm',
        fallback_triggered: false,
        listening_mode: 'reference',
        mood_regulation_mode: 'maintain',
        reference_resolved: true,
        latency_ms: 420,
        candidate_count: 120,
        result_count: 8,
        playlist_status: 'fallback_links',
        prompt_consented: false,
        request: { consented_raw_prompt: null },
        browser_ai_diagnostics: {},
        engine_input: {},
        candidates_summary: [],
        final_recommendations: [{ position: 1, title: 'Long Blue Light', artist: 'Leif Vollebekk', score: 0.92 }],
        feedback: { thumbs: 'up', rating: 8, comment: 'Great pacing, loved the warm ending', submitted_at: '2026-12-21T00:01:00.000Z' },
      },
    ],
  };

  const jsonl = exportMod.formatExportJsonl(sampleExport).split('\n');
  assert.equal(jsonl.length, 2);
  assert.equal(JSON.parse(jsonl[0]).type, 'manifest');
  assert.equal(JSON.parse(jsonl[1]).feedback.thumbs, 'up');
  assert.equal(JSON.parse(jsonl[1]).feedback.rating, 8);

  const csv = exportMod.formatExportCsv(sampleExport);
  assert.match(csv, /^# manifest=/);
  assert.match(csv, /"Great pacing, loved the warm ending"/);

  const retCfg = runsMod.getRetentionConfig();
  assert.ok(retCfg.traceDays >= 1);
  assert.ok(retCfg.promptDays >= 1);
  assert.ok(retCfg.feedbackDays >= 1);
});
