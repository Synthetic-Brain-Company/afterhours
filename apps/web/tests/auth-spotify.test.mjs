import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');
const neonDriverUrl = import.meta.resolve('@neondatabase/serverless');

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

  js = js.replace(/(from\s+['"])([^'"]+)(['"])/g, (full, pre, spec, post) => {
    if (spec === '@neondatabase/serverless') {
      return `${pre}${neonDriverUrl}${post}`;
    }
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
const cryptoMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/security/crypto.ts'), cache));
const oauthMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/spotify/user-oauth.ts'), cache));

const TEST_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_CONFIG = {
  clientId: 'sp-client',
  clientSecret: 'sp-secret',
  redirectUri: 'https://afterhours-nine-omega.vercel.app/api/spotify/callback',
};

test('AES-256-GCM encrypts/decrypts tokens and detects tampering', () => {
  const plaintext = 'spotify-refresh-token-secret-value';
  const env1 = cryptoMod.encryptSecret(plaintext, TEST_KEY);
  const env2 = cryptoMod.encryptSecret(plaintext, TEST_KEY);
  assert.notEqual(env1, env2, 'random IV must yield unique ciphertexts');
  assert.equal(env1.includes(plaintext), false);
  assert.equal(cryptoMod.decryptSecret(env1, TEST_KEY), plaintext);

  const flipChar = env1.at(-5) === 'A' ? 'B' : 'A';
  const tampered = `${env1.slice(0, -5)}${flipChar}${env1.slice(-4)}`;
  assert.throws(() => cryptoMod.decryptSecret(tampered, TEST_KEY));
  assert.throws(() => cryptoMod.resolveEncryptionKey('too-short'));
});

test('generateOAuthState and constantTimeEqual behave securely', () => {
  const s1 = cryptoMod.generateOAuthState();
  const s2 = cryptoMod.generateOAuthState();
  assert.ok(s1.length >= 40);
  assert.notEqual(s1, s2);
  assert.equal(cryptoMod.constantTimeEqual(s1, s1), true);
  assert.equal(cryptoMod.constantTimeEqual(s1, s2), false);
  assert.equal(cryptoMod.constantTimeEqual(s1, 'short'), false);
});

test('loadSpotifyOAuthConfig enforces HTTPS outside localhost', () => {
  assert.equal(
    oauthMod.loadSpotifyOAuthConfig({
      SPOTIFY_CLIENT_ID: 'a',
      SPOTIFY_CLIENT_SECRET: 'b',
      SPOTIFY_REDIRECT_URI: 'http://localhost:3000/api/spotify/callback',
    })?.redirectUri,
    'http://localhost:3000/api/spotify/callback'
  );
  assert.throws(() =>
    oauthMod.loadSpotifyOAuthConfig({
      SPOTIFY_CLIENT_ID: 'a',
      SPOTIFY_CLIENT_SECRET: 'b',
      SPOTIFY_REDIRECT_URI: 'http://evil.example.com/callback',
    })
  );
});

test('buildSpotifyAuthorizeUrl requests only required minimal scopes', () => {
  const url = new URL(
    oauthMod.buildSpotifyAuthorizeUrl({
      clientId: 'cid',
      redirectUri: TEST_CONFIG.redirectUri,
      state: 'abc123',
    })
  );
  assert.equal(url.origin, 'https://accounts.spotify.com');
  assert.equal(url.searchParams.get('state'), 'abc123');
  assert.deepEqual(url.searchParams.get('scope')?.split(' '), [
    'user-read-email',
    'playlist-modify-private',
    'playlist-modify-public',
  ]);
});

test('getValidUserSpotifyAccessToken serializes concurrent refreshes (single-flight)', async () => {
  let refreshCalls = 0;
  let savedTokens = null;
  const expiredAccount = {
    id: 'acc-1',
    userId: 'user-1',
    provider: 'spotify',
    providerUserId: 'sp-u1',
    providerDisplayName: 'Test Listener',
    providerEmail: 'listener@example.com',
    accessTokenEncrypted: cryptoMod.encryptSecret('old-access', TEST_KEY),
    refreshTokenEncrypted: cryptoMod.encryptSecret('old-refresh', TEST_KEY),
    tokenExpiresAt: new Date(Date.now() - 10_000).toISOString(),
    scopes: ['playlist-modify-private'],
    connectedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const deps = {
    config: TEST_CONFIG,
    encryptionKey: TEST_KEY,
    getAccount: async () => expiredAccount,
    saveTokens: async (inp) => {
      savedTokens = inp;
    },
    disconnect: async () => {},
    fetchImpl: async () => {
      refreshCalls++;
      await new Promise((r) => setTimeout(r, 30));
      return new Response(
        JSON.stringify({
          access_token: 'fresh-access',
          refresh_token: 'fresh-refresh',
          expires_in: 3600,
          scope: 'user-read-email playlist-modify-private',
        }),
        { status: 200 }
      );
    },
  };

  const [t1, t2] = await Promise.all([
    oauthMod.getValidUserSpotifyAccessToken('user-1', deps),
    oauthMod.getValidUserSpotifyAccessToken('user-1', deps),
  ]);
  assert.equal(refreshCalls, 1, 'concurrent callers must share one refresh request');
  assert.equal(t1, 'fresh-access');
  assert.equal(t2, 'fresh-access');
  assert.equal(cryptoMod.decryptSecret(savedTokens.accessTokenEncrypted, TEST_KEY), 'fresh-access');
  assert.equal(cryptoMod.decryptSecret(savedTokens.refreshTokenEncrypted, TEST_KEY), 'fresh-refresh');
});

test('revoked Spotify refresh token auto-disconnects and demands reconnect', async () => {
  let disconnectedUser = null;
  const expiredAccount = {
    id: 'acc-2',
    userId: 'user-revoked',
    provider: 'spotify',
    providerUserId: 'sp-u2',
    providerDisplayName: null,
    providerEmail: null,
    accessTokenEncrypted: cryptoMod.encryptSecret('expired', TEST_KEY),
    refreshTokenEncrypted: cryptoMod.encryptSecret('revoked-refresh', TEST_KEY),
    tokenExpiresAt: new Date(Date.now() - 1000).toISOString(),
    scopes: [],
    connectedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  await assert.rejects(
    () =>
      oauthMod.getValidUserSpotifyAccessToken('user-revoked', {
        config: TEST_CONFIG,
        encryptionKey: TEST_KEY,
        getAccount: async () => expiredAccount,
        saveTokens: async () => {},
        disconnect: async (uid) => {
          disconnectedUser = uid;
        },
        fetchImpl: async () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }),
      }),
    oauthMod.SpotifyReconnectRequiredError
  );
  assert.equal(disconnectedUser, 'user-revoked');
});

test('createUserSpotifyPlaylist supports both private and public playlists', async () => {
  const seenBodies = [];
  const fetchImpl = async (url, init) => {
    if (String(url).endsWith('/me/playlists')) {
      seenBodies.push(JSON.parse(init.body));
      return new Response(
        JSON.stringify({
          id: 'pl-123',
          external_urls: { spotify: 'https://open.spotify.com/playlist/pl-123' },
        }),
        { status: 201 }
      );
    }
    return new Response(JSON.stringify({ snapshot_id: 'snap-1' }), { status: 201 });
  };

  const priv = await oauthMod.createUserSpotifyPlaylist({
    accessToken: 'tok',
    name: 'Late Night',
    description: 'Private arc',
    trackUris: ['spotify:track:1'],
    isPublic: false,
    fetchImpl,
  });
  const pub = await oauthMod.createUserSpotifyPlaylist({
    accessToken: 'tok',
    name: 'Morning Light',
    description: 'Public arc',
    trackUris: ['spotify:track:2'],
    isPublic: true,
    fetchImpl,
  });

  assert.equal(priv.externalUrl, 'https://open.spotify.com/playlist/pl-123');
  assert.equal(pub.trackCount, 1);
  assert.equal(seenBodies[0].public, false);
  assert.equal(seenBodies[1].public, true);
});
