import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { DEFAULT_STATE, FAMILIES, FAMILY_IDS, FAMILY_MIGRATIONS, PATTERN_OPTIONS, createSvg, exportRecipe, importRecipe, normalizeState, selectFamily, familyForState } from '../src/engine.ts';

const fixtures = JSON.parse(readFileSync(new URL('./fixtures/consolidation-v1.json', import.meta.url), 'utf8'));
for (const { state, geometryHash } of fixtures) {
  test(`migrate ${state.family} / ${state.seedStyle} / gradient ${state.gradientEnabled} without changing paths`, () => {
    const recipe = JSON.stringify({ app: 'ptrnns', version: 1, state });
    const migrated = importRecipe(recipe);
    assert.equal(migrated.family, FAMILY_MIGRATIONS[state.family as keyof typeof FAMILY_MIGRATIONS].family);
    assert.equal(migrated.layoutFamily, state.family);
    assert.deepEqual(normalizeState(migrated), migrated);
    assert.deepEqual(importRecipe(exportRecipe(migrated)), migrated);
    assert.deepEqual([migrated.zoom, migrated.frameX, migrated.frameY], [state.zoom, state.frameX, state.frameY]);
    const svg = createSvg(migrated);
    // Compare the original motif before framing and the retired opacity mask.
    // The golden geometry was extracted only after verifying each historical full-SVG hash.
    const start = svg.indexOf('<g transform="translate(', svg.indexOf('clip-path="url(#ptrnns-frame)"'));
    const end = svg.indexOf('</g></g><pattern id="ptrnns-repeat"', start);
    assert.ok(start >= 0 && end > start);
    assert.equal(createHash('sha256').update(svg.slice(start, end)).digest('hex'), geometryHash);
  });
}

test('the library has only canonical families, with searchable historical names', () => {
  assert.equal(FAMILIES.length, 27);
  assert.equal(new Set(FAMILIES.map(f => f.id)).size, 27);
  assert.deepEqual([...FAMILY_IDS].sort(), FAMILIES.map(f => f.id).sort());
  for (const [legacy, target] of Object.entries(FAMILY_MIGRATIONS)) {
    assert.ok(!FAMILIES.some(f => f.id === legacy));
    assert.ok(FAMILIES.find(f => f.id === target.family)!.aliases!.includes(legacy));
  }
});

test('motif, method and field compose independently and preserve the seeded layout namespace', () => {
  const base = selectFamily(DEFAULT_STATE, 'noiseCrosses');
  for (const rasterMode of PATTERN_OPTIONS.rasterMode) {
    for (const rasterField of PATTERN_OPTIONS.rasterField) {
      const outputs = new Set<string>();
      for (const rasterShape of PATTERN_OPTIONS.rasterShape) {
        const value = normalizeState({ ...base, rasterMode, rasterField, rasterShape });
        assert.equal(value.layoutFamily, 'noiseCrosses');
        assert.deepEqual(importRecipe(exportRecipe(value)), value);
        const svg = createSvg(value);
        assert.equal(svg, createSvg(value));
        assert.doesNotMatch(svg, /NaN|undefined|Infinity|<image/);
        outputs.add(svg.slice(svg.indexOf('<defs>')));
      }
      assert.equal(outputs.size, rasterMode === 'glyphs' ? 1 : 5);
    }
  }
});

test('invalid mode/layout values normalize safely, and selecting a family resets its mode', () => {
  const invalid = normalizeState({ ...DEFAULT_STATE, family: 'noiseHalftone', layoutFamily: 'truchet', rasterShape: '<script>', rasterMode: '__proto__', rasterField: 'missing' });
  assert.equal(invalid.layoutFamily, 'noiseHalftone');
  assert.equal(invalid.rasterShape, 'circle');
  assert.equal(invalid.rasterMode, 'halftone');
  assert.equal(invalid.rasterField, 'noise');
  const legacy = selectFamily(DEFAULT_STATE, 'flowDots');
  assert.equal(legacy.family, 'noiseHalftone');
  assert.equal(legacy.rasterField, 'wave');
  const reset = selectFamily(legacy, 'noiseHalftone');
  assert.equal(reset.rasterField, 'noise');
  assert.equal(reset.rasterShape, 'circle');
  assert.equal(reset.layoutFamily, 'noiseHalftone');
  assert.equal(familyForState(selectFamily(DEFAULT_STATE, 'noiseLines')).noise, true);
  assert.equal(familyForState(selectFamily(DEFAULT_STATE, 'noiseLines')).focus, true);
  assert.equal(familyForState(selectFamily(DEFAULT_STATE, 'dashFields')).noise, undefined);
});
