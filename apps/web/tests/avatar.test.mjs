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

test('generateSeededAvatar deterministically generates valid SVG data URIs across all 5 CC0 styles', () => {
  for (const style of avatarMod.AVATAR_STYLES) {
    const a = avatarMod.generateSeededAvatar({ style: style.id, seed: 'long-blue-light', size: 160 });
    const b = avatarMod.generateSeededAvatar({ style: style.id, seed: 'long-blue-light', size: 160 });
    const c = avatarMod.generateSeededAvatar({ style: style.id, seed: 'different-seed', size: 160 });

    assert.equal(a.svg, b.svg, `${style.id} must be deterministic for same seed`);
    assert.equal(a.dataUri, b.dataUri);
    assert.notEqual(a.svg, c.svg, `${style.id} must vary across different seeds`);
    assert.ok(a.dataUri.startsWith('data:image/svg+xml;'), `${style.id} must produce SVG data URI`);
    assert.match(a.svg, /^<svg[\s>]/);
    assert.match(a.pressCode, /^AH-[0-9A-F]{6}$/);
  }
});

test('buildDefaultAvatarSeed derives clean handle without leaking email syntax', () => {
  const seed = avatarMod.buildDefaultAvatarSeed('Mridul Barman', '7f3a12bc-9999');
  assert.equal(seed, 'mridul-barman-7f3a');
  assert.equal(seed.includes('@'), false);
});

test('normalizeAvatarStyle and normalizeAvatarSeed safely sanitize invalid inputs', () => {
  assert.equal(avatarMod.normalizeAvatarStyle('unknown'), 'rings');
  assert.equal(avatarMod.normalizeAvatarStyle('lorelei'), 'lorelei');
  assert.equal(avatarMod.normalizeAvatarSeed('   '), 'afterhours-listener');
  assert.equal(avatarMod.normalizeAvatarSeed('x'.repeat(100)).length, 64);
});
