import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');

function transpileAvatarModule() {
  const absPath = path.join(webRoot, 'lib/avatar.ts');
  const source = readFileSync(absPath, 'utf8');
  let js = ts.transpileModule(source, {
    fileName: absPath,
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
    },
  }).outputText;

  js = js.replace(/(from\s+['"])(@dicebear\/[^'"]+)(['"])/g, (_full, pre, spec, post) => {
    return `${pre}${import.meta.resolve(spec)}${post}`;
  });

  return `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`;
}

const avatarMod = await import(transpileAvatarModule());

test('generateSeededAvatar deterministically builds Thumbs SVG data URIs without network calls', () => {
  const a = avatarMod.generateSeededAvatar({ seed: 'long-blue-light', size: 168 });
  const b = avatarMod.generateSeededAvatar({ seed: 'long-blue-light', size: 168 });
  const c = avatarMod.generateSeededAvatar({ seed: 'different-seed', size: 168 });

  assert.equal(a.svg, b.svg);
  assert.equal(a.dataUri, b.dataUri);
  assert.notEqual(a.svg, c.svg);
  assert.ok(a.dataUri.startsWith('data:image/svg+xml;'));
  assert.match(a.svg, /^<svg[\s>]/);
});

test('buildDefaultAvatarSeed derives clean handle without leaking email syntax', () => {
  const seed = avatarMod.buildDefaultAvatarSeed('Mridul Barman', '7f3a12bc-9999');
  assert.equal(seed, 'mridul-barman-7f3a');
  assert.equal(seed.includes('@'), false);
});
