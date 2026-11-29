import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_STATE, FAMILIES, LIMITS, VALUE_LIMITS, createSvg, normalizeState, selectFamily, makeVariation, randomizeParameters, randomizeColors, importRecipe, exportRecipe } from '../src/engine.ts';
import { NOISE_BLENDS, NOISE_DEFAULTS, blendNoise, createNoiseField } from '../src/noise.ts';

test('layered noise is deterministic, bounded, continuous and has exact blend endpoints', () => {
  const a = createNoiseField(NOISE_DEFAULTS, 'field'), b = createNoiseField(NOISE_DEFAULTS, 'field');
  for (let i = -100; i < 100; i++) {
    const x = i * 17.34, y = i * -29.71;
    assert.equal(a(x, y), b(x, y));
    assert.ok(a(x, y) >= 0 && a(x, y) <= 1);
    assert.ok(Math.abs(a(x, y) - a(x + 0.001, y)) < 0.001);
  }
  for (const mode of NOISE_BLENDS) assert.equal(blendNoise(0.3, 0.8, 0, mode), 0.3);
  assert.equal(blendNoise(0.3, 0.8, 1, 'mix'), 0.8);
  assert.equal(blendNoise(0.3, 0.8, 1, 'multiply'), 0.24);
  assert.equal(blendNoise(0.3, 0.8, 1, 'difference'), 0.5);
  assert.equal(blendNoise(0.3, 0.8, 1, 'screen'), 0.8600000000000001);
});

test('noise settings normalize, round-trip and affect geometry independently of the lattice', () => {
  const base = selectFamily(DEFAULT_STATE, 'noiseHalftone');
  const art = (state: typeof base) => createSvg(state).split('</metadata>')[1];
  for (const changes of [{ noiseScale: 7 }, { noiseDetail: 1 }, { noiseMix: 100 }, { noiseWarp: 100 }, { noiseContrast: 5 }, { noiseBlend: 'difference' as const }]) {
    const edited = { ...base, ...changes };
    assert.deepEqual(importRecipe(exportRecipe(edited)), edited);
    assert.notEqual(art(edited), art(base));
  }
  for (const noiseBlend of NOISE_BLENDS) assert.equal(art({ ...base, noiseMix: 0, noiseBlend }), art({ ...base, noiseMix: 0 }));
  assert.equal(normalizeState({ ...base, noiseBlend: '<script>', noiseDetail: 1000, noiseMix: -50 }).noiseDetail, 5);
  assert.equal(normalizeState({ noiseMix: -50 }).noiseMix, 0);
  assert.equal(normalizeState({ noiseBlend: 'unknown' }).noiseBlend, 'mix');
});

for (const family of FAMILIES) {
  test(`${family.id}: deterministic, vector-only and seed-sensitive`, () => {
    const state = selectFamily(DEFAULT_STATE, family.id);
    const svg = createSvg(state);
    assert.equal(svg, createSvg(state));
    assert.match(svg, /xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    const segments = [...svg.matchAll(/<path d="([^"]+)"/g)].flatMap(match => match[1].match(/M/gi) || []);
    if (family.id === 'lineGenerator') assert.equal(segments.length, 2); // Frame clip and one curve.
    else assert.ok(segments.length > 5);
    assert.doesNotMatch(svg, /NaN|Infinity|undefined|<image|<canvas|<foreignObject|<script/);
    const stripMetadata = (input: string) => input.replace(/<title>.*?<\/title>|<metadata>.*?<\/metadata>/gs, '');
    assert.notEqual(stripMetadata(svg), stripMetadata(createSvg({ ...state, seed: 'another-seed' })));
  });

  test(`${family.id}: extremes stay finite and bounded`, () => {
    const state = selectFamily(DEFAULT_STATE, family.id);
    for (const edge of [0, 1] as const) {
      const values = Object.fromEntries(Object.entries(LIMITS).map(([key, limits]) => [key, limits[edge]]));
      const svg = createSvg(normalizeState({ ...state, ...values, width: edge ? 16000 : 64, height: edge ? 64 : 16000 }));
      assert.doesNotMatch(svg, /NaN|Infinity|undefined/);
      assert.ok(svg.length < 8_000_000, `${family.id}: SVG exceeded 8 MB`);
      assert.ok((svg.match(/<path /g) || []).length < 25000);
    }
  });
}

test('uniform output scaling preserves geometry', () => {
  const inner = (svg: string) => svg.slice(svg.indexOf('<defs>'));
  for (const family of FAMILIES) {
    const state = selectFamily(DEFAULT_STATE, family.id);
    assert.equal(inner(createSvg(state)), inner(createSvg({ ...state, width: 6000, height: 6000 })));
  }
});

test('recipe round trip retains every parameter and Unicode seed', () => {
  const state = normalizeState({ ...DEFAULT_STATE, seed: 'форма 🌱 & <test>', transparent: true, width: 6000, height: 2000 });
  assert.deepEqual(importRecipe(exportRecipe(state)), state);
  const svg = createSvg(state);
  assert.ok(svg.includes('&lt;test&gt;'));
  assert.ok(!svg.includes('<test>'));
  assert.equal((svg.match(new RegExp(`fill="${state.background}"`, 'g')) || []).length, 0);
});

test('untrusted recipe fields cannot inject SVG or unbounded numeric values', () => {
  const state = normalizeState({ family: '__proto__', width: Infinity, height: -10, density: 1e12, angle: NaN, foreground: '"><script/>', background: '#fff', seed: 'a'.repeat(500), transparent: 'true', extra: 'anything' });
  assert.equal(state.family, DEFAULT_STATE.family);
  assert.equal(state.width, DEFAULT_STATE.width);
  assert.equal(state.height, 64);
  assert.equal(state.density, VALUE_LIMITS.density[1]);
  assert.equal(state.foreground, DEFAULT_STATE.foreground);
  assert.equal(state.seed.length, 64);
  assert.equal(state.transparent, false);
  assert.equal(Object.keys(state).length, Object.keys(DEFAULT_STATE).length);
  assert.doesNotMatch(createSvg(state, '"><script/>'), /<script/);
});

test('invalid and future recipe formats fail explicitly', () => {
  for (const text of ['no json', 'null', '[]', '{}', '{"app":"ptrnns","version":2,"state":{}}', 'a'.repeat(50001)]) {
    assert.throws(() => importRecipe(text));
  }
});

test('variations are reproducible and retain format, family and palette', () => {
  const state = { ...DEFAULT_STATE, width: 2400, height: 1600, transparent: true };
  const a = makeVariation(state, 'variation');
  assert.deepEqual(a, makeVariation(state, 'variation'));
  assert.notDeepEqual(a, makeVariation(state, 'another'));
  for (const key of ['width', 'height', 'transparent', 'family', 'foreground', 'background'] as const) assert.equal(a[key], state[key]);
});

test('older recipes retain legacy geometry and new settings round-trip', () => {
  const recipe = JSON.parse(exportRecipe(DEFAULT_STATE));
  for (const field of ['seedStyle', 'size', 'focusX', 'focusY', 'gradientEnabled', 'gradientStrength', 'gradientAngle']) {
    delete recipe.state[field];
  }
  const legacy = importRecipe(JSON.stringify(recipe));
  assert.equal(legacy.seedStyle, 'legacy');
  assert.equal(legacy.size, 100);
  assert.deepEqual([legacy.focusX, legacy.focusY], [0, 0]);
  assert.equal(legacy.gradientEnabled, false);
  const varied = { ...legacy, size: 120, gradientEnabled: true, gradientAngle: 120, gradientStrength: -90 };
  assert.deepEqual(importRecipe(exportRecipe(varied)), varied);
});

test('each focus axis changes the visible geometry and survives recipe exchange', () => {
  const geometry = (state: typeof DEFAULT_STATE) => createSvg(state).split('</metadata>')[1];
  for (const family of FAMILIES.filter(family => family.focus)) {
    const base = selectFamily(DEFAULT_STATE, family.id);
    for (const key of ['focusX', 'focusY'] as const) {
      const moved = { ...base, [key]: 70 };
      assert.notEqual(geometry(moved), geometry(base), family.id + ' ' + key);
      assert.deepEqual(importRecipe(exportRecipe(moved)), moved);
    }
  }
});

test('ribbon gap changes with gradient direction after rotating the pattern', () => {
  const state = { ...DEFAULT_STATE, angle: 90, gradientAngle: 0, gradientStrength: 100 };
  const geometry = (input: typeof state) => createSvg(input).split('rotate(90)">')[1];
  assert.equal(geometry(state), geometry({ ...state, gradientEnabled: true, gradientStrength: 0 }));
  const forward = geometry({ ...state, gradientEnabled: true });
  const backward = geometry({ ...state, gradientEnabled: true, gradientAngle: 180 });
  assert.notEqual(forward, backward);
  const firstWidth = (svg: string) => {
    const match = svg.match(/M(-?[\d.]+),[-\d.]+L(-?[\d.]+),/)!;
    return Number(match[2]) - Number(match[1]);
  };
  assert.ok(firstWidth(forward) < firstWidth(backward));
  assert.notEqual(geometry(state), geometry({ ...state, size: 75 }));
});

test('parameter randomization is reproducible and upgrades legacy seeds', () => {
  const state = { ...DEFAULT_STATE, seedStyle: 'legacy' as const, gradientEnabled: true };
  const randomized = randomizeParameters(state, 'parameter-example');
  assert.deepEqual(randomized, randomizeParameters(state, 'parameter-example'));
  assert.notDeepEqual(randomized, randomizeParameters(state, 'different-example'));
  assert.equal(randomized.seedStyle, 'structural');
  for (const key of ['width', 'height', 'transparent', 'family', 'foreground', 'background', 'gradientEnabled'] as const) {
    assert.equal(randomized[key], state[key]);
  }
});

test('color randomization produces distinct reproducible HEX pairs independent of the geometry seed', () => {
  const pairs = new Set();
  for (let i = 0; i < 80; i++) {
    const seed = String(i);
    const colors = randomizeColors(seed);
    assert.deepEqual(colors, randomizeColors(seed));
    assert.notEqual(colors.foreground, colors.background);
    assert.match(colors.foreground, /^#[A-F0-9]{6}$/);
    assert.match(colors.background, /^#[A-F0-9]{6}$/);
    pairs.add(colors.foreground + colors.background);
  }
  assert.equal(pairs.size, 80);
});

test('gradient target selection is normalized and older recipes retain the weight effect', () => {
  const base = { ...DEFAULT_STATE, gradientEnabled: true };
  const recipe = JSON.parse(exportRecipe(base));
  delete recipe.state.gradientTargets;
  assert.deepEqual(importRecipe(JSON.stringify(recipe)), base);
  const legacy = { ...base, gradientTargets: ['opacity'] };
  const migrated = importRecipe(JSON.stringify({ ...recipe, state: legacy }));
  assert.equal(migrated.gradientEnabled, false);
  assert.deepEqual(migrated.gradientTargets, ['weight']);
  assert.deepEqual(normalizeState({ ...base, gradientTargets: ['opacity', 'unknown', 'weight', 'opacity'] }).gradientTargets, ['weight']);
});

test('independent gradients affect each family spatially and compose in SVG and recipes', () => {
  const art = (state: typeof DEFAULT_STATE) => createSvg(state).split('</metadata>')[1];
  for (const family of FAMILIES) {
    const base = selectFamily(DEFAULT_STATE, family.id);
    const active = { ...base, gradientStrength: 90, gradientAngle: 14, gradientEnabled: true };
    const normal = art(base);
    for (const target of ['weight', 'distortion'] as const) {
      const state = { ...active, gradientTargets: [target] };
      assert.notEqual(art(state), normal, family.id + ' ' + target);
      assert.notEqual(art(state), art({ ...state, gradientAngle: -166 }), family.id + ' direction');
      assert.equal(art({ ...state, gradientStrength: 0 }), normal);
    }
    const all = normalizeState({ ...active, gradientTargets: ['weight', 'distortion'] });
    assert.deepEqual(importRecipe(exportRecipe(all)), all);
    assert.doesNotMatch(art(all), /NaN|Infinity|undefined/);
    assert.equal(art({ ...all, gradientEnabled: false }), normal);
    assert.equal(art({ ...all, gradientTargets: [] }), normal);
  }
});

test('saved framing round-trips and older recipes keep the default frame', () => {
  const old = JSON.parse(exportRecipe(DEFAULT_STATE));
  for (const key of ['frameX', 'frameY', 'zoom']) delete old.state[key];
  const original = importRecipe(JSON.stringify(old));
  assert.deepEqual([original.frameX, original.frameY, original.zoom], [0, 0, 100]);
  const framed = { ...original, frameX: 0.1, frameY: -0.2, zoom: 200 };
  assert.deepEqual(importRecipe(exportRecipe(framed)), framed);
  assert.match(createSvg(framed), /viewBox="350 50 500 500"/);
});

test('typed parameters exceed the track limits and affect exported geometry', () => {
  const base = { ...DEFAULT_STATE, density: 32, size: 150 };
  const edited = { ...base, density: 48, size: 220, weight: 120, rhythm: 18, distortion: 140, angle: 325, chaos: 115, phase: -25 };
  assert.deepEqual(importRecipe(exportRecipe(edited)), edited);
  const geometry = (s: typeof base) => createSvg(s).split('</metadata>')[1];
  assert.notEqual(geometry({ ...base, density: 48 }), geometry(base));
  assert.notEqual(geometry(edited), geometry(base));
});

test('the gradient multiplier scales each target, supports zero, and round-trips', () => {
  const art = (s: typeof DEFAULT_STATE) => createSvg(s).split('</metadata>')[1];
  for (const target of ['weight', 'distortion'] as const) {
    const base = { ...DEFAULT_STATE, gradientEnabled: true, gradientTargets: [target], gradientStrength: -40 };
    assert.equal(art({ ...base, gradientMultiplier: 2 }), art({ ...base, gradientStrength: -80 }));
    assert.equal(art({ ...base, gradientMultiplier: 0 }), art({ ...base, gradientEnabled: false }));
    const amplified = { ...base, gradientMultiplier: 6.25 };
    assert.notEqual(art(amplified), art(base));
    assert.deepEqual(importRecipe(exportRecipe(amplified)), amplified);
  }
});

test('Line Generator exports one curve for every shape and restores legacy brush recipes as clean lines', () => {
  const base = selectFamily(DEFAULT_STATE, 'lineGenerator');
  const art = (s: typeof base) => createSvg(s).split('</metadata>')[1];
  const shapes = new Set<string>();
  for (const lineShape of ['organic', 'loops', 'spiral', 'wave', 'ribbon'] as const) {
    const state = { ...base, lineShape, transparent: true, lineEnds: 'free' as const, density: 10, lineSmoothness: 39 };
    const geometry = art(state);
    assert.deepEqual(importRecipe(exportRecipe(state)), state);
    assert.doesNotMatch(geometry, /data-paper|opacity=|<filter|<image/);
    const spine = geometry.match(/<path d="(M[^"]+)" fill="none" stroke=/g);
    assert.equal(spine?.length, 1);
    assert.equal(spine![0].match(/C/g)?.length, state.density - 1);
    shapes.add(spine![0]);
    for (const lineBrush of ['airbrush', 'glow', 'ink']) {
      const legacy = JSON.stringify({ app: 'ptrnns', version: 1, state: { ...state, lineBrush } });
      assert.deepEqual(importRecipe(legacy), state);
      assert.equal(art(importRecipe(legacy)), geometry);
    }
  }
  assert.equal(shapes.size, 5);
  for (const patch of [{ lineEnds: 'free' as const }, { lineSmoothness: 0 }, { chaos: 0 }, { size: 130 }, { phase: 10 }, { rhythm: 2 }]) {
    assert.notEqual(art({ ...base, ...patch }), art(base));
  }
  assert.equal(normalizeState({ ...base, lineSmoothness: -10, density: 1 }).density, 2);
  assert.equal(normalizeState({ ...base, lineSmoothness: -10 }).lineSmoothness, 0);
  const dense = normalizeState({ ...base, density: 64, size: 400, rhythm: 24, distortion: 200, weight: 200 });
  assert.ok(createSvg(dense).length < 8_000_000);
});
