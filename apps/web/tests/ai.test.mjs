import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

// Tiny in-memory TypeScript loader for testing apps/web/lib modules without adding test runners.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(webRoot, '../..');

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

  const zodUrl = import.meta.resolve('zod');
  // Rewrite relative and @/ imports to data URLs recursively
  js = js.replace(/(from\s+['"])([^'"]+)(['"])/g, (full, pre, spec, post) => {
    if (spec === 'zod') return `${pre}${zodUrl}${post}`;
    if (spec === '@afterhours/shared') {
      const target = path.join(repoRoot, 'packages/shared/src/index.ts');
      return `${pre}${transpileToDataUrl(target, cache)}${post}`;
    }
    if (spec.startsWith('@/')) {
      const target = resolveTs(path.join(webRoot, spec.slice(2)));
      return `${pre}${transpileToDataUrl(target, cache)}${post}`;
    }
    if (spec.startsWith('.')) {
      const target = resolveTs(path.resolve(path.dirname(absPath), spec));
      return `${pre}${transpileToDataUrl(target, cache)}${post}`;
    }
    return full;
  });

  const url = `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`;
  cache.set(absPath, url);
  return url;
}

function resolveTs(base) {
  if (base.endsWith('.ts')) return base;
  return `${base}.ts`;
}

const cache = new Map();
const schemasMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/ai/schemas.ts'), cache));
const errorsMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/ai/errors.ts'), cache));
const geminiMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/ai/gemini.ts'), cache));
const groqMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/ai/groq.ts'), cache));
const openRouterMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/ai/openrouter.ts'), cache));
const factoryMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/ai/factory.ts'), cache));
const httpMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/ai/http.ts'), cache));
const configMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/config.ts'), cache));
const rateLimitMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/privacy/rate-limit.ts'), cache));

const VALID_PROFILE = {
  reference_track: { title: 'Long Blue Light', artist: 'Leif Vollebekk' },
  reference_artists: ['Leif Vollebekk'],
  desired_emotions: {
    nostalgia: 0.9,
    tenderness: 0.8,
    peacefulness: 0.7,
    sadness: 0.4,
  },
  musical_preferences: {
    acoustic: 0.9,
    intimate_vocals: 0.9,
    dreamy: 0.9,
  },
  constraints: {
    avoid_excessive_sadness: true,
    avoid_high_tempo_peaks: true,
    avoid_aggressive_vocals: false,
    instrumental_friendly: false,
  },
  mood_regulation_mode: 'maintain',
  summary: 'Nostalgic, dreamy acoustic mood with sadness capped.',
};

test('PreferenceProfileSchema accepts valid extraction and rejects out-of-range scores', () => {
  const ok = schemasMod.PreferenceProfileSchema.safeParse(VALID_PROFILE);
  assert.equal(ok.success, true);

  const bad = schemasMod.PreferenceProfileSchema.safeParse({
    ...VALID_PROFILE,
    desired_emotions: { nostalgia: 1.5 },
  });
  assert.equal(bad.success, false);
});

test('DiscoverRequestSchema enforces prompt length limit', () => {
  const tooLong = schemasMod.DiscoverRequestSchema.safeParse({
    prompt: 'a'.repeat(501),
  });
  assert.equal(tooLong.success, false);

  const valid = schemasMod.DiscoverRequestSchema.safeParse({
    prompt: 'Long Blue Light by Leif Vollebekk',
    regulationMode: 'maintain',
  });
  assert.equal(valid.success, true);
});

test('GeminiProvider sends x-goog-api-key header and validates JSON output', async () => {
  let capturedUrl = '';
  let capturedHeaders;
  let capturedBody;

  const mockFetch = async (url, init) => {
    capturedUrl = String(url);
    capturedHeaders = init.headers;
    capturedBody = JSON.parse(init.body);
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify(VALID_PROFILE) }] } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const provider = new geminiMod.GeminiProvider({
    apiKey: 'gem-test',
    model: 'gemini-test-flash',
    maxRetries: 0,
    fetchImpl: mockFetch,
  });

  const result = await provider.generateStructuredOutput(
    'test prompt',
    schemasMod.PreferenceProfileSchema,
    { nativeSchema: schemasMod.GEMINI_PREFERENCE_RESPONSE_SCHEMA }
  );

  assert.match(capturedUrl, /models\/gemini-test-flash:generateContent$/);
  assert.equal(capturedHeaders['x-goog-api-key'], 'gem-test');
  assert.equal(capturedBody.generationConfig.responseMimeType, 'application/json');
  assert.equal(result.reference_track.title, 'Long Blue Light');
});

test('GroqProvider sends Bearer token and json_object response_format', async () => {
  let capturedHeaders;
  let capturedBody;

  const mockFetch = async (_url, init) => {
    capturedHeaders = init.headers;
    capturedBody = JSON.parse(init.body);
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: '```json\n' + JSON.stringify(VALID_PROFILE) + '\n```' } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const provider = new groqMod.GroqProvider({
    apiKey: 'groq-test',
    model: 'groq-open-test',
    maxRetries: 0,
    fetchImpl: mockFetch,
  });

  const result = await provider.generateStructuredOutput(
    'test prompt',
    schemasMod.PreferenceProfileSchema
  );

  assert.equal(capturedHeaders.Authorization, 'Bearer groq-test');
  assert.deepEqual(capturedBody.response_format, { type: 'json_object' });
  assert.equal(result.mood_regulation_mode, 'maintain');
});

test('OpenRouterProvider blocks non-free models unless explicitly opted in', async () => {
  const paidBlocked = new openRouterMod.OpenRouterProvider({
    apiKey: 'or-test',
    model: 'anthropic/claude-paid-example',
    allowPaidModels: false,
  });

  await assert.rejects(
    () => paidBlocked.generateText('hello'),
    (err) => err instanceof errorsMod.PaidModelBlockedError
  );

  const freeOk = new openRouterMod.OpenRouterProvider({
    apiKey: 'or-test',
    model: 'example/model:free',
    allowPaidModels: false,
    fetchImpl: async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), {
        status: 200,
      }),
  });
  assert.equal(await freeOk.generateText('hello'), 'ok');
});

test('generateStructuredWithFallback switches from Gemini 429 quota to Groq', async () => {
  const calls = [];
  const mockFetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes('generativelanguage.googleapis.com')) {
      return new Response('RESOURCE_EXHAUSTED: quota exceeded', { status: 429 });
    }
    return new Response(
      JSON.stringify({ choices: [{ message: { content: JSON.stringify(VALID_PROFILE) } }] }),
      { status: 200 }
    );
  };

  const config = configMod.loadAIConfig({
    AI_PRIMARY_PROVIDER: 'gemini',
    AI_FALLBACK_PROVIDER: 'groq',
    GEMINI_API_KEY: 'gem-key',
    GEMINI_MODEL: 'gem-flash-model',
    GROQ_API_KEY: 'groq-key',
    GROQ_MODEL: 'groq-open-model',
  });

  const result = await factoryMod.generateStructuredWithFallback({
    prompt: 'Long Blue Light',
    schema: schemasMod.PreferenceProfileSchema,
    config,
    fetchImpl: mockFetch,
  });

  assert.equal(calls.length, 2);
  assert.equal(result.provider, 'groq');
  assert.equal(result.fallbackTriggered, true);
  assert.equal(result.attempts[0].errorCode, 'QUOTA_EXCEEDED');
});

test('generateStructuredWithFallback throws when both providers fail validation or quota', async () => {
  const mockFetch = async () => new Response('rate limit', { status: 429 });

  const config = configMod.loadAIConfig({
    AI_PRIMARY_PROVIDER: 'gemini',
    AI_FALLBACK_PROVIDER: 'groq',
    GEMINI_API_KEY: 'gem-key',
    GEMINI_MODEL: 'gem-flash-model',
    GROQ_API_KEY: 'groq-key',
    GROQ_MODEL: 'groq-open-model',
  });

  await assert.rejects(
    () =>
      factoryMod.generateStructuredWithFallback({
        prompt: 'test',
        schema: schemasMod.PreferenceProfileSchema,
        config,
        fetchImpl: mockFetch,
      }),
    (err) => err instanceof errorsMod.RateLimitError
  );
});

test('fetchProviderJson retries transient 503 once and succeeds', async () => {
  let count = 0;
  const data = await httpMod.fetchProviderJson({
    provider: 'gemini',
    url: 'https://example.test',
    init: { method: 'POST' },
    timeoutMs: 2_000,
    maxRetries: 1,
    fetchImpl: async () => {
      count += 1;
      if (count === 1) return new Response('unavailable', { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
  });

  assert.equal(count, 2);
  assert.deepEqual(data, { ok: true });
});

test('SlidingWindowRateLimiter enforces limit and resets after window', () => {
  const limiter = new rateLimitMod.SlidingWindowRateLimiter(2, 10_000);
  assert.equal(limiter.check('127.0.0.1', 0).allowed, true);
  assert.equal(limiter.check('127.0.0.1', 1_000).allowed, true);
  assert.equal(limiter.check('127.0.0.1', 2_000).allowed, false);
  assert.equal(limiter.check('127.0.0.1', 10_500).allowed, true);
});
