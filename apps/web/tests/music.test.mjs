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
const normMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/music/normalize.ts'), cache));
const mbMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/music/musicbrainz.ts'), cache));
const resolverMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/music/resolver.ts'), cache));

test('parseTrackTitle extracts variant tags and strips suffixes cleanly', () => {
  const orig = normMod.parseTrackTitle('Long Blue Light');
  assert.equal(orig.normalized, 'long blue light');
  assert.equal(orig.versionTag, 'original');

  const live = normMod.parseTrackTitle('Sparks (Live at Brixton)');
  assert.equal(live.normalized, 'sparks');
  assert.equal(live.versionTag, 'live');

  const remaster = normMod.parseTrackTitle('Pink Moon - 2012 Remaster');
  assert.equal(remaster.normalized, 'pink moon');
  assert.equal(remaster.versionTag, 'remaster');

  const remix = normMod.parseTrackTitle('Holocene [Ambient Remix]');
  assert.equal(remix.normalized, 'holocene');
  assert.equal(remix.versionTag, 'remix');
});

test('tokenSimilarity folds accents and punctuation', () => {
  assert.equal(normMod.tokenSimilarity('Ólafur Arnalds', 'Olafur Arnalds'), 1);
  assert.ok(normMod.tokenSimilarity('Long Blue Light', 'Long Blue') > 0.6);
});

test('resolveReferenceTrack prefers studio original over live version', async () => {
  const res = await resolverMod.resolveReferenceTrack({
    title: 'Sparks',
    artist: 'Coldplay',
    localSearch: async () => [
      { id: '1', title: 'Sparks (Live)', artist: 'Coldplay', versionTag: 'live' },
      { id: '2', title: 'Sparks', artist: 'Coldplay', versionTag: 'original' },
    ],
  });

  assert.equal(res.status, 'matched');
  assert.equal(res.match.id, '2');
});

test('resolveFromCandidates returns ambiguous instead of silently guessing a tie', () => {
  const res = resolverMod.resolveFromCandidates(
    { title: 'Home' },
    [
      { source: 'musicbrainz', id: 'a', title: 'Home', artist: 'Artist A', versionTag: 'original', confidence: 0.92 },
      { source: 'musicbrainz', id: 'b', title: 'Home', artist: 'Artist B', versionTag: 'original', confidence: 0.91 },
    ]
  );

  assert.equal(res.status, 'ambiguous');
  assert.equal(res.candidates.length, 2);
});

test('resolveFromCandidates marks low confidence matches ambiguous', () => {
  const res = resolverMod.resolveFromCandidates(
    { title: 'Unknown Song', artist: 'Nobody' },
    [
      { source: 'musicbrainz', id: 'a', title: 'Other Song', artist: 'Someone', versionTag: 'original', confidence: 0.41 },
    ]
  );

  assert.equal(res.status, 'ambiguous');
});

test('MusicBrainzClient sends descriptive User-Agent header and parses recording', async () => {
  let seenUA = '';
  let seenUrl = '';
  const client = new mbMod.MusicBrainzClient({
    userAgent: 'AfterhoursTest/0.1 (test@afterhours.example)',
    minIntervalMs: 0,
    fetchImpl: async (url, init) => {
      seenUrl = String(url);
      seenUA = init.headers['User-Agent'];
      return new Response(
        JSON.stringify({
          recordings: [
            {
              id: 'mb-1',
              score: 98,
              title: 'Long Blue Light',
              length: 231000,
              'artist-credit': [{ name: 'Leif Vollebekk', artist: { id: 'ar-1', name: 'Leif Vollebekk' } }],
              releases: [{ title: 'New Ways', date: '2019-11-01' }],
            },
          ],
        }),
        { status: 200 }
      );
    },
  });

  const rows = await client.searchRecording({ title: 'Long Blue Light', artist: 'Leif Vollebekk' });
  assert.match(seenUrl, /musicbrainz\.org\/ws\/2\/recording/);
  assert.match(seenUA, /AfterhoursTest/);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].releaseYear, 2019);
  assert.equal(rows[0].mbScore, 0.98);
});
