import assert from 'node:assert/strict';

const baseUrl = process.argv[2] || 'https://afterhours-nine-omega.vercel.app';

async function check() {
  console.log(`E2E smoke check against ${baseUrl}`);

  for (const route of ['/', '/discovering', '/how-it-works', '/results', '/auth/sign-in', '/auth/sign-up', '/auth/forgot-password', '/auth/verify-email']) {
    const res = await fetch(`${baseUrl}${route}`);
    assert.equal(res.status, 200, `${route} expected 200, got ${res.status}`);
    assert.equal(res.headers.get('set-cookie'), null, `${route} must not emit Set-Cookie`);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    console.log(`  PASS GET ${route} -> 200 (headers ok, no cookies)`);
  }

  const spStatusRes = await fetch(`${baseUrl}/api/spotify/status`);
  assert.equal(spStatusRes.status, 401, 'unauthenticated /api/spotify/status must return 401');
  console.log('  PASS GET /api/spotify/status (unauth) -> 401');

  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  assert.match(healthRes.headers.get('cache-control') || '', /no-store/);
  assert.equal(healthRes.headers.get('set-cookie'), null);
  const health = await healthRes.json();
  assert.equal(health.status, 'ok');
  assert.equal(health.ai?.mode, 'in_browser');
  assert.equal(health.ai?.externalInferenceApis, false);
  console.log(`  PASS GET /api/health -> mode=${health.ai.mode} externalAI=${health.ai.externalInferenceApis}`);

  const emptyRes = await fetch(`${baseUrl}/api/discover`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ moodTags: [] }),
  });
  assert.equal(emptyRes.status, 400, 'empty payload must return 400');
  console.log('  PASS POST /api/discover (empty) -> 400');

  const longRes = await fetch(`${baseUrl}/api/discover`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'a'.repeat(501) }),
  });
  assert.equal(longRes.status, 400, 'oversized prompt must return 400');
  console.log('  PASS POST /api/discover (>500 chars) -> 400');

  // Privacy-first payload: structured preferences extracted in browser, ZERO raw prompt text sent.
  const validRes = await fetch(`${baseUrl}/api/discover`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      moodTags: ['nostalgia', 'dreamy'],
      regulationMode: 'change',
      constraints: {
        avoidExcessiveSadness: true,
        avoidHighTempoPeaks: true,
        instrumentalFriendly: false,
      },
      profile: {
        reference_track: { title: 'Long Blue Light', artist: 'Leif Vollebekk' },
        reference_artists: ['Leif Vollebekk'],
        desired_emotions: {
          nostalgia: 0.9,
          wonder: 0.8,
          tenderness: 0.78,
          peacefulness: 0.72,
          sadness: 0.4,
          valence: 0.46,
          arousal: 0.34,
        },
        musical_preferences: { acoustic: 0.85, dreamy: 0.85 },
        constraints: {
          avoid_excessive_sadness: true,
          avoid_high_tempo_peaks: true,
          avoid_aggressive_vocals: false,
          instrumental_friendly: false,
        },
        mood_regulation_mode: 'change',
        summary: 'nostalgic, dreamy without excessive sadness',
      },
      engineUsed: 'transformers-wasm',
      modelId: 'Xenova/all-MiniLM-L6-v2',
    }),
  });
  assert.equal(validRes.status, 200, `valid discover expected 200, got ${validRes.status}`);
  assert.equal(validRes.headers.get('set-cookie'), null, 'discover must not emit Set-Cookie');
  assert.match(validRes.headers.get('cache-control') || '', /no-store/);
  const data = await validRes.json();
  assert.equal(data.mode, 'in_browser');
  console.log(
    `  PASS POST /api/discover (structured, no raw prompt) -> 200 mode=${data.mode} rec=${Boolean(data.recommendations)} latency=${data.latencyMs}ms`
  );
}

check().catch((err) => {
  console.error('E2E smoke failed:', err);
  process.exit(1);
});
