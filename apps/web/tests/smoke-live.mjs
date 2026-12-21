import assert from 'node:assert/strict';

const baseUrl = process.argv[2] || 'https://afterhours-nine-omega.vercel.app';

async function check() {
  console.log(`E2E smoke check against ${baseUrl}`);

  for (const route of ['/', '/how-it-works', '/results']) {
    const res = await fetch(`${baseUrl}${route}`);
    assert.equal(res.status, 200, `${route} expected 200, got ${res.status}`);
    assert.equal(res.headers.get('set-cookie'), null, `${route} must not emit Set-Cookie`);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    console.log(`  PASS GET ${route} -> 200 (headers ok, no cookies)`);
  }

  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  assert.match(healthRes.headers.get('cache-control') || '', /no-store/);
  assert.equal(healthRes.headers.get('set-cookie'), null);
  const health = await healthRes.json();
  assert.equal(health.status, 'ok');
  console.log(`  PASS GET /api/health -> phase=${health.phase}`);

  const shortRes = await fetch(`${baseUrl}/api/discover`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'hi' }),
  });
  assert.equal(shortRes.status, 400, 'short prompt must return 400');
  console.log('  PASS POST /api/discover (short) -> 400');

  const longRes = await fetch(`${baseUrl}/api/discover`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'a'.repeat(501) }),
  });
  assert.equal(longRes.status, 400, 'oversized prompt must return 400');
  console.log('  PASS POST /api/discover (>500 chars) -> 400');

  const validRes = await fetch(`${baseUrl}/api/discover`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: 'Long Blue Light by Leif Vollebekk, nostalgic and dreamy, not too depressing',
      moodTags: ['nostalgia', 'dreamy'],
      regulationMode: 'change',
      constraints: {
        avoidExcessiveSadness: true,
        avoidHighTempoPeaks: true,
        instrumentalFriendly: false,
      },
    }),
  });
  assert.equal(validRes.status, 200, `valid discover expected 200, got ${validRes.status}`);
  assert.equal(validRes.headers.get('set-cookie'), null, 'discover must not emit Set-Cookie');
  assert.match(validRes.headers.get('cache-control') || '', /no-store/);
  const data = await validRes.json();
  assert.ok(data.mode === 'live_ai' || data.mode === 'preview');
  console.log(
    `  PASS POST /api/discover (valid) -> 200 mode=${data.mode} rec=${Boolean(data.recommendations)} latency=${data.latencyMs}ms`
  );
}

check().catch((err) => {
  console.error('E2E smoke failed:', err);
  process.exit(1);
});
