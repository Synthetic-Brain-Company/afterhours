import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');

function walkFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walkFiles(full));
    else if (/\.(ts|tsx|js|mjs|css)$/.test(entry)) out.push(full);
  }
  return out;
}

test('recommendation_runs schema stores zero PII, network, or unconsented raw prompt columns', () => {
  const schema = readFileSync(path.join(webRoot, 'lib/db/schema.ts'), 'utf8');
  const match = schema.match(/export const recommendationRuns = pgTable\([\s\S]*?\n\);/);
  assert.ok(match, 'recommendationRuns table must exist');
  const tableDef = match[0];

  for (const forbidden of [
    'raw_prompt',
    'rawPrompt',
    'email',
    'phone',
    'ip_address',
    'ipAddress',
    'user_agent',
    'userAgent',
    'session_id',
    'sessionId',
    'cookie',
    'spotify_token',
  ]) {
    assert.equal(
      tableDef.includes(forbidden),
      false,
      `recommendation_runs must not store "${forbidden}"`
    );
  }
  assert.equal(tableDef.includes('promptConsented'), true, 'recommendation_runs must track explicit promptConsented flag');
});

test('client components never reference server secrets or third-party trackers', () => {
  const clientFiles = [
    ...walkFiles(path.join(webRoot, 'components')),
    ...walkFiles(path.join(webRoot, 'app')).filter((f) => !f.includes(`${path.sep}api${path.sep}`)),
  ];

  const forbiddenSecrets = [
    'DATABASE_URL',
    'NEON_AUTH_COOKIE_SECRET',
    'TOKEN_ENCRYPTION_KEY',
    'GEMINI_API_KEY',
    'GROQ_API_KEY',
    'OPENROUTER_API_KEY',
    'SPOTIFY_CLIENT_SECRET',
    'SPOTIFY_REFRESH_TOKEN',
  ];
  const forbiddenTrackers = [
    'googletagmanager',
    'google-analytics',
    'gtag(',
    'fbq(',
    'hotjar',
    'mixpanel',
    'segment.com',
    'posthog',
    'document.cookie',
  ];

  for (const file of clientFiles) {
    const src = readFileSync(file, 'utf8');
    for (const secret of forbiddenSecrets) {
      assert.equal(src.includes(secret), false, `${path.basename(file)} references ${secret}`);
    }
    for (const tracker of forbiddenTrackers) {
      assert.equal(
        src.toLowerCase().includes(tracker.toLowerCase()),
        false,
        `${path.basename(file)} includes tracker pattern "${tracker}"`
      );
    }
  }
});

test('API routes explicitly disable caching and public discovery routes never set cookies', () => {
  const publicApiFiles = [
    path.join(webRoot, 'app/api/discover/route.ts'),
    path.join(webRoot, 'app/api/health/route.ts'),
  ];
  for (const file of publicApiFiles) {
    const src = readFileSync(file, 'utf8');
    assert.match(src, /Cache-Control.*no-store/, `${path.basename(file)} must send Cache-Control: no-store`);
    assert.equal(src.includes('Set-Cookie'), false, `${path.basename(file)} must not set cookies`);
    assert.equal(src.includes('.cookies.set'), false, `${path.basename(file)} must not set cookies`);
  }

  // Ensure Spotify API routes never return token columns or decrypted tokens.
  const spotifyApiFiles = walkFiles(path.join(webRoot, 'app/api/spotify'));
  for (const file of spotifyApiFiles) {
    const src = readFileSync(file, 'utf8');
    assert.match(src, /no-store/, `${path.basename(file)} must send Cache-Control: no-store`);
    for (const forbiddenField of [
      'accessTokenEncrypted',
      'refreshTokenEncrypted',
      'access_token_encrypted',
      'refresh_token_encrypted',
      'refresh_token:',
    ]) {
      assert.equal(
        src.includes(`return NextResponse.json(`) && src.includes(forbiddenField),
        false,
        `${path.basename(file)} must not leak ${forbiddenField}`
      );
    }
  }
});

test('preview catalogue and recommendation engine never invent Spotify track or playlist URLs', () => {
  const preview = readFileSync(path.join(webRoot, 'lib/preview-catalogue.ts'), 'utf8');
  const engine = readFileSync(path.join(webRoot, 'lib/recommendation/engine.ts'), 'utf8');
  for (const src of [preview, engine]) {
    assert.equal(
      src.includes('open.spotify.com/track/'),
      false,
      'must not hardcode invented /track/ URLs'
    );
    assert.equal(
      src.includes('open.spotify.com/playlist/'),
      false,
      'must not hardcode invented /playlist/ URLs'
    );
  }
});

test('discover route discards raw prompts instead of logging them', () => {
  const route = readFileSync(path.join(webRoot, 'app/api/discover/route.ts'), 'utf8');
  assert.equal(route.includes('console.log('), false, 'discover route must not log visitor inputs');
  assert.equal(route.includes('console.info('), false, 'discover route must not log visitor inputs');
});

test('no external hosted AI inference APIs remain in app, components, or lib', () => {
  const files = [
    ...walkFiles(path.join(webRoot, 'app')),
    ...walkFiles(path.join(webRoot, 'components')),
    ...walkFiles(path.join(webRoot, 'lib')),
  ];
  const forbiddenHosts = [
    'generativelanguage.googleapis.com',
    'api.groq.com',
    'openrouter.ai',
    'api.openai.com',
    'api.anthropic.com',
    'GEMINI_API_KEY',
    'GROQ_API_KEY',
    'OPENROUTER_API_KEY',
  ];
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    for (const host of forbiddenHosts) {
      assert.equal(
        src.includes(host),
        false,
        `${path.relative(webRoot, file)} must not reference external AI provider "${host}"`
      );
    }
  }
});
