import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');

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

  js = js.replace(/(from\s+['"])([^'"]+)(['"])/g, (full, pre, spec, post) => {
    if (spec.startsWith('.')) {
      const target = path.resolve(path.dirname(absPath), spec.endsWith('.ts') ? spec : `${spec}.ts`);
      return `${pre}${transpileToDataUrl(target, cache)}${post}`;
    }
    return full;
  });

  const url = `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`;
  cache.set(absPath, url);
  return url;
}

const cache = new Map();
const authMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/spotify/auth.ts'), cache));
const clientMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/spotify/client.ts'), cache));
const fallbackMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/spotify/fallback.ts'), cache));

const TEST_CONFIG = {
  clientId: 'cid',
  clientSecret: 'csecret',
  refreshToken: 'rtoken',
};

test('SpotifyClient clamps search limit to 10 and uses POST /me/playlists + /items', async () => {
  authMod.clearSpotifyTokenCache();
  const seen = [];
  const mockFetch = async (url, init) => {
    const u = String(url);
    seen.push({ url: u, method: init?.method ?? 'GET' });
    if (u.includes('accounts.spotify.com/api/token')) {
      return new Response(JSON.stringify({ access_token: 'tok-1', expires_in: 3600 }), { status: 200 });
    }
    if (u.includes('/v1/search')) {
      assert.match(u, /limit=10(&|$)/);
      return new Response(
        JSON.stringify({
          tracks: {
            items: [
              {
                id: 't1',
                uri: 'spotify:track:t1',
                name: 'Long Blue Light',
                artists: [{ name: 'Leif Vollebekk' }],
                external_urls: { spotify: 'https://open.spotify.com/track/t1' },
              },
            ],
          },
        }),
        { status: 200 }
      );
    }
    if (u.endsWith('/v1/me/playlists')) {
      return new Response(
        JSON.stringify({
          id: 'pl1',
          external_urls: { spotify: 'https://open.spotify.com/playlist/pl1' },
        }),
        { status: 201 }
      );
    }
    if (u.endsWith('/v1/playlists/pl1/items')) {
      return new Response(JSON.stringify({ snapshot_id: 'snap1' }), { status: 201 });
    }
    return new Response('unexpected', { status: 500 });
  };

  const client = new clientMod.SpotifyClient(TEST_CONFIG, mockFetch);
  const found = await client.searchTrack('Long Blue Light', 'Leif Vollebekk', 50);
  assert.equal(found.length, 1);

  const pl = await client.createPlaylistWithTracks({
    name: 'Afterhours test',
    description: 'desc',
    trackUris: [found[0].uri],
  });
  assert.equal(pl.externalUrl, 'https://open.spotify.com/playlist/pl1');
  assert.ok(seen.some((s) => s.url.endsWith('/v1/me/playlists') && s.method === 'POST'));
  assert.ok(seen.some((s) => s.url.endsWith('/v1/playlists/pl1/items') && s.method === 'POST'));
});

test('deliverSpotifyPlaylistOrFallback returns unavailable_no_premium when unconfigured', async () => {
  const res = await fallbackMod.deliverSpotifyPlaylistOrFallback({
    playlistName: 'Test',
    description: 'Test',
    tracks: [{ title: 'Long Blue Light', artist: 'Leif Vollebekk' }],
    config: null,
  });
  assert.equal(res.status, 'unavailable_no_premium');
  assert.equal(res.playlistUrl, null);
});

test('deliverSpotifyPlaylistOrFallback never claims created on HTTP 403', async () => {
  authMod.clearSpotifyTokenCache();
  const mockFetch = async (url) => {
    if (String(url).includes('accounts.spotify.com/api/token')) {
      return new Response(JSON.stringify({ access_token: 'tok-2', expires_in: 3600 }), { status: 200 });
    }
    return new Response('Forbidden', { status: 403 });
  };

  const res = await fallbackMod.deliverSpotifyPlaylistOrFallback({
    playlistName: 'Test',
    description: 'Test',
    tracks: [{ title: 'Long Blue Light', artist: 'Leif Vollebekk' }],
    config: TEST_CONFIG,
    fetchImpl: mockFetch,
  });
  assert.equal(res.status, 'unavailable_api_error');
  assert.equal(res.playlistUrl, null);
});

test('buildSpotifySearchUrl emits valid open.spotify.com search link only', () => {
  const url = fallbackMod.buildSpotifySearchUrl('Long Blue Light', 'Leif Vollebekk');
  assert.equal(url, 'https://open.spotify.com/search/Long%20Blue%20Light%20Leif%20Vollebekk');
});
