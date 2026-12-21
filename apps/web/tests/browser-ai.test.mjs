import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');
const sharedIndex = path.resolve(webRoot, '../../packages/shared/src/index.ts');
const zodUrl = import.meta.resolve('zod');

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
    if (spec === 'zod') {
      return `${pre}${zodUrl}${post}`;
    }
    if (spec === '@afterhours/shared') {
      return `${pre}${transpileToDataUrl(sharedIndex, cache)}${post}`;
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

const cache = new Map();
const schemasMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/browser-ai/schemas.ts'), cache));
const apiSchemasMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/ai/schemas.ts'), cache));
const rulesMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/browser-ai/rules-provider.ts'), cache));
const transformersMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/browser-ai/transformers-provider.ts'), cache));
const factoryMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/browser-ai/factory.ts'), cache));
const configMod = await import(transpileToDataUrl(path.join(webRoot, 'lib/config.ts'), cache));

function makeUnitVec(seed, dim = 384) {
  const arr = new Float32Array(dim);
  let norm = 0;
  for (let i = 0; i < dim; i++) {
    const v = Math.sin(seed * 13.7 + i * 0.41);
    arr[i] = v;
    norm += v * v;
  }
  const s = Math.sqrt(norm) || 1;
  for (let i = 0; i < dim; i++) arr[i] /= s;
  return arr;
}

function makeFakeEmbedder(dim = 384) {
  return async (input) => {
    const items = Array.isArray(input) ? input : [input];
    const data = new Float32Array(items.length * dim);
    items.forEach((text, idx) => {
      const seed = text.toLowerCase().includes('sad') ? 2.1 : text.toLowerCase().includes('dreamy') ? 4.3 : 1.7 + idx * 0.05;
      data.set(makeUnitVec(seed, dim), idx * dim);
    });
    return { data, dims: [items.length, dim] };
  };
}

test('1. song title and artist only extracts reference_song cleanly', async () => {
  const provider = new rulesMod.RuleBasedMusicUnderstandingProvider();
  const prefs = await provider.analyse('Long Blue Light by Leif Vollebekk');
  assert.equal(prefs.reference_song?.title, 'Long Blue Light');
  assert.equal(prefs.reference_song?.artist, 'Leif Vollebekk');
  assert.equal(prefs.constraints.avoid_excessive_sadness, false);
  assert.equal(prefs.is_estimate, true);
});

test('2. mood description only leaves reference_song null and extracts emotions', async () => {
  const provider = new rulesMod.RuleBasedMusicUnderstandingProvider();
  const prefs = await provider.analyse('Warm, peaceful, nostalgic acoustic evening atmosphere');
  assert.equal(prefs.reference_song, null);
  assert.ok(prefs.desired_emotions.includes('nostalgic'));
  assert.ok(prefs.desired_emotions.includes('peaceful'));
  assert.equal(prefs.energy, 'low');
  assert.ok((prefs.musical_preferences.acoustic ?? 0) > 0.6);
});

test('3. song title with emotional preferences and negative constraint', async () => {
  const provider = new rulesMod.RuleBasedMusicUnderstandingProvider();
  const prefs = await provider.analyse(
    "I'm listening to Long Blue Light by Leif Vollebekk. I love its nostalgic, dreamy and melancholic atmosphere. Find me more songs like this, but not too depressing."
  );
  assert.equal(prefs.reference_song?.title, 'Long Blue Light');
  assert.equal(prefs.reference_song?.artist, 'Leif Vollebekk');
  assert.ok(prefs.desired_emotions.includes('nostalgic'));
  assert.ok(prefs.desired_emotions.includes('dreamy'));
  assert.ok(prefs.desired_emotions.includes('melancholic'));
  assert.ok(prefs.avoid_emotions.includes('depressing'));
  assert.equal(prefs.constraints.avoid_excessive_sadness, true);
  assert.ok(prefs.emotion_scores.sadness <= 0.44);
});

test('4. contradictory emotional preferences stay valid and balanced', async () => {
  const provider = new rulesMod.RuleBasedMusicUnderstandingProvider();
  const prefs = await provider.analyse('I want something sad and melancholic but also uplifting and happy');
  assert.doesNotThrow(() => schemasMod.MusicPreferencesSchema.parse(prefs));
  assert.ok(prefs.desired_emotions.includes('melancholic'));
  assert.ok(prefs.desired_emotions.includes('uplifting'));
  assert.ok(prefs.emotion_scores.valence >= 0 && prefs.emotion_scores.valence <= 1);
});

test('5. explicit avoid excessive sadness caps sadness and lifts valence floor', async () => {
  const provider = new rulesMod.RuleBasedMusicUnderstandingProvider();
  const prefs = await provider.analyse('dreamy somber late night songs without excessive sadness or bleakness');
  assert.equal(prefs.constraints.avoid_excessive_sadness, true);
  assert.ok(prefs.emotion_scores.sadness <= 0.44);
  assert.ok(prefs.emotion_scores.valence >= 0.42);
});

test('6. misspelled song, artist, and mood words do not crash extraction', async () => {
  const provider = new rulesMod.RuleBasedMusicUnderstandingProvider();
  const prefs = await provider.analyse('Long Blu Lite by Lief Vollebek, nostaligic and dreemy');
  assert.equal(prefs.reference_song?.title, 'Long Blu Lite');
  assert.equal(prefs.reference_song?.artist, 'Lief Vollebek');
  assert.ok(prefs.desired_emotions.includes('dreamy'));
  assert.doesNotThrow(() => schemasMod.MusicPreferencesSchema.parse(prefs));
});

test('7. long descriptions are bounded and validated cleanly', async () => {
  const provider = new rulesMod.RuleBasedMusicUnderstandingProvider();
  const longText = 'warm acoustic nostalgic dreamy calm atmosphere '.repeat(25);
  const prefs = await provider.analyse(longText);
  assert.ok(prefs.desired_experience.length <= 220);
  assert.doesNotThrow(() => schemasMod.MusicPreferencesSchema.parse(prefs));
});

test('8. empty input throws clear validation error', async () => {
  const provider = new rulesMod.RuleBasedMusicUnderstandingProvider();
  await assert.rejects(() => provider.analyse('   '), /Describe a song, artist, or mood/);
});

test('9. model download failure falls back to deterministic rules without throwing', async () => {
  factoryMod.resetBrowserMusicProviderForTests();
  const res = await factoryMod.analyseInBrowser('nostalgic acoustic guitar', {
    transformersOptions: {
      probeCapabilities: async () => ({
        hasWindow: true,
        hasWebGPU: true,
        hasWasm: true,
        deviceMemoryGb: 8,
        lowMemory: false,
        recommendedBackend: 'webgpu',
      }),
      loadPipeline: async () => {
        throw new Error('Network offline while downloading ONNX model');
      },
    },
  });
  assert.equal(res.preferences.engine_used, 'deterministic-rules');
  assert.ok(res.fallbackReason?.includes('offline'));
  factoryMod.resetBrowserMusicProviderForTests();
});

test('10. WebGPU unavailable switches cleanly to WASM backend', async () => {
  const seenDevices = [];
  const neural = new transformersMod.TransformersMusicUnderstandingProvider({
    probeCapabilities: async () => ({
      hasWindow: true,
      hasWebGPU: false,
      hasWasm: true,
      deviceMemoryGb: 4,
      lowMemory: false,
      recommendedBackend: 'wasm',
    }),
    loadPipeline: async ({ device }) => {
      seenDevices.push(device);
      return makeFakeEmbedder(384);
    },
  });

  await neural.initialise();
  assert.deepEqual(seenDevices, ['wasm']);
  assert.equal(neural.backend, 'wasm');
  const prefs = await neural.analyse('Long Blue Light by Leif Vollebekk, nostalgic and dreamy, not too depressing');
  assert.equal(prefs.engine_used, 'transformers-wasm');
  assert.equal(prefs.model_id, 'Xenova/all-MiniLM-L6-v2');
  assert.equal(prefs.constraints.avoid_excessive_sadness, true);
});

test('11. low-memory device skips neural download and falls back to rules', async () => {
  factoryMod.resetBrowserMusicProviderForTests();
  let loaderCalled = false;
  const res = await factoryMod.analyseInBrowser('calm piano', {
    transformersOptions: {
      probeCapabilities: async () => ({
        hasWindow: true,
        hasWebGPU: false,
        hasWasm: true,
        deviceMemoryGb: 1,
        lowMemory: true,
        recommendedBackend: 'rules',
      }),
      loadPipeline: async () => {
        loaderCalled = true;
        return makeFakeEmbedder(384);
      },
    },
  });
  assert.equal(loaderCalled, false);
  assert.equal(res.preferences.engine_used, 'deterministic-rules');
  assert.ok(res.fallbackReason?.toLowerCase().includes('low memory'));
  factoryMod.resetBrowserMusicProviderForTests();
});

test('12. slow mobile device timeout falls back to deterministic rules', async () => {
  factoryMod.resetBrowserMusicProviderForTests();
  const res = await factoryMod.analyseInBrowser('warm evening folk', {
    transformersOptions: {
      initTimeoutMs: 40,
      probeCapabilities: async () => ({
        hasWindow: true,
        hasWebGPU: false,
        hasWasm: true,
        deviceMemoryGb: 4,
        lowMemory: false,
        recommendedBackend: 'wasm',
      }),
      loadPipeline: async () =>
        new Promise((resolve) => setTimeout(() => resolve(makeFakeEmbedder(384)), 250)),
    },
  });
  assert.equal(res.preferences.engine_used, 'deterministic-rules');
  assert.ok(res.fallbackReason?.toLowerCase().includes('timed out'));
  factoryMod.resetBrowserMusicProviderForTests();
});

test('13. invalid model embedding output is rejected and falls back cleanly to rules', async () => {
  const broken = new transformersMod.TransformersMusicUnderstandingProvider({
    probeCapabilities: async () => ({
      hasWindow: true,
      hasWebGPU: false,
      hasWasm: true,
      deviceMemoryGb: 4,
      lowMemory: false,
      recommendedBackend: 'wasm',
    }),
    loadPipeline: async () => {
      let calls = 0;
      return async (input) => {
        calls++;
        if (calls === 1) return makeFakeEmbedder(384)(input);
        return { data: new Float32Array([Number.NaN, Number.NaN, Number.NaN]) };
      };
    },
  });
  await broken.initialise();

  const res = await factoryMod.analyseInBrowser('peaceful guitar', { provider: broken });
  assert.equal(res.preferences.engine_used, 'deterministic-rules');
  assert.ok(res.fallbackReason);
});

test('toPreferenceProfile and DiscoverRequestSchema accept privacy-first payloads without raw prompt', async () => {
  const provider = new rulesMod.RuleBasedMusicUnderstandingProvider();
  const prefs = await provider.analyse('Long Blue Light by Leif Vollebekk, nostalgic and dreamy');
  const profile = schemasMod.toPreferenceProfile(prefs);
  const parsedReq = apiSchemasMod.DiscoverRequestSchema.safeParse({
    moodTags: ['nostalgia', 'dreamy'],
    regulationMode: 'maintain',
    constraints: {
      avoidExcessiveSadness: true,
      avoidHighTempoPeaks: false,
      instrumentalFriendly: false,
    },
    profile,
    engineUsed: prefs.engine_used,
    modelId: prefs.model_id,
  });
  assert.equal(parsedReq.success, true);
  assert.equal(parsedReq.data.prompt, undefined);
  assert.equal(configMod.loadAppConfig().externalInferenceApis, false);
});

test('explainTrackMatchInBrowser produces jargon-free plain writeup using browser embeddings and falls back cleanly', async () => {
  const sampleInput = {
    prompt: 'Long Blue Light by Leif Vollebekk, nostalgic and dreamy without being depressing',
    moodTags: ['nostalgia', 'dreamy'],
    regulationMode: 'maintain',
    avoidExcessiveSadness: true,
    referenceTrack: { title: 'Long Blue Light', artist: 'Leif Vollebekk' },
    track: {
      title: 'Holocene',
      artist: 'Bon Iver',
      position: 2,
      totalTracks: 8,
      tempoBpm: 74,
      valence: 0.46,
      arousal: 0.39,
      nostalgia: 0.89,
      sadness: 0.38,
      acousticness: 0.84,
      matchReason: 'Matches indie folk; 84% acoustic texture.',
      transitionNote: '-2 BPM; smooth acoustic arc.',
    },
  };

  const neuralProvider = new transformersMod.TransformersMusicUnderstandingProvider({
    probeCapabilities: async () => ({
      hasWindow: true,
      hasWebGPU: true,
      hasWasm: true,
      deviceMemoryGb: 8,
      lowMemory: false,
      recommendedBackend: 'webgpu',
    }),
    loadPipeline: async () => makeFakeEmbedder(384),
  });
  await neuralProvider.initialise();

  const neuralRes = await factoryMod.explainTrackMatchInBrowser(sampleInput, {
    provider: neuralProvider,
  });
  assert.equal(neuralRes.usedNeuralModel, true);
  assert.ok(neuralRes.text.includes('Long Blue Light'));
  assert.ok(neuralRes.text.includes('Holocene'));
  assert.equal(/\b(valence|arousal|gems)\b/i.test(neuralRes.text), false);

  const rulesProvider = new rulesMod.RuleBasedMusicUnderstandingProvider();
  const fallbackRes = await factoryMod.explainTrackMatchInBrowser(sampleInput, {
    provider: rulesProvider,
  });
  assert.equal(fallbackRes.usedNeuralModel, false);
  assert.ok(fallbackRes.text.includes('Holocene'));
  assert.equal(/\b(valence|arousal|gems)\b/i.test(fallbackRes.text), false);
});

test('multi-clause reference and cultural/era facets extract cleanly for unusual prompts', async () => {
  const rules = new rulesMod.RuleBasedMusicUnderstandingProvider();
  const shoe = await rules.analyse('Dreamy shoegaze with walls of reverb, like Loveless by My Bloody Valentine');
  assert.equal(shoe.reference_song?.title, 'Loveless');
  assert.equal(shoe.reference_song?.artist, 'My Bloody Valentine');
  assert.ok(shoe.genre_hints.includes('shoegaze'));

  const cityPop = await rules.analyse('1970s Japanese city pop for a neon night drive');
  assert.equal(cityPop.era_decade, 1970);
  assert.deepEqual(cityPop.language_hints, ['ja']);
  assert.deepEqual(cityPop.country_hints, ['JP']);
  assert.ok(cityPop.genre_hints.includes('city pop'));

  const yeye = await rules.analyse('Playful sunny French ye-ye pop from the 1960s');
  assert.equal(yeye.era_decade, 1960);
  assert.deepEqual(yeye.language_hints, ['fr']);
  assert.deepEqual(yeye.country_hints, ['FR']);
});
