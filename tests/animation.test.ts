import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_STATE, patternGeometry, exportRecipe, importRecipe, normalizeState, selectFamily } from '../src/engine.ts';
import { DEFAULT_ANIMATION } from '../src/animation-settings.ts';
import { activeTracks, cycleSeconds, frameCount, sampleFrame } from '../src/animation.ts';
import { animatedSvg } from '../src/animated-svg.ts';

test('animation settings migrate, validate and survive a recipe round trip', () => {
  const legacy = normalizeState({ family: 'ribbons', seed: 'old' });
  assert.deepEqual(legacy.animation, DEFAULT_ANIMATION);
  const state = normalizeState({ ...legacy, animation: { tracks: { angle: 60, density: -20, gradientMultiplier: 0.345, seed: 3 }, duration: NaN, speed: 20, fps: -1, waveform: 'constructor' } });
  assert.deepEqual(state.animation, { tracks: { angle: 60, density: -20, gradientMultiplier: 0.35 }, duration: 4, speed: 8, fps: 60, waveform: 'sine', mode: 'loop', easing: 'linear' });
  assert.deepEqual(importRecipe(exportRecipe(state)), state);
  assert.deepEqual(normalizeState({ animation: { tracks: {} } }).animation.tracks, {});
});

test('timeline samples stay within parameter limits, honor speed and loop back to the base', () => {
  for (const waveform of ['sine', 'triangle', 'pulse'] as const) {
    const state = normalizeState({ ...DEFAULT_STATE, weight: 195, animation: { waveform, duration: 4, speed: 2, tracks: { angle: 30, weight: 15 } } });
    const count = frameCount(state.animation);
    assert.equal(cycleSeconds(state.animation), 2);
    assert.equal(count, 120);
    assert.equal(sampleFrame(state, count), state);
    assert.equal(sampleFrame(state, count / 4).angle, waveform === 'pulse' ? 7.5 : 15);
    assert.equal(sampleFrame(state, count / 2).weight, 200);
    assert.equal(sampleFrame(state, count * 3 / 4).angle, waveform === 'pulse' ? 7.5 : 15);
    assert.equal(state.angle, 0);
    assert.equal(state.weight, 195);
  }
  assert.equal(frameCount({ ...DEFAULT_ANIMATION, duration: 30, speed: 0.25, fps: 30 }), 3600);
  assert.equal(frameCount({ ...DEFAULT_ANIMATION, duration: 0.5, speed: 4, fps: 6 }), 4);
  assert.deepEqual(activeTracks(normalizeState({ weight: 200, animation: { tracks: { weight: 10 }, waveform: 'pulse' } })), []);
  const base = normalizeState({ ...DEFAULT_STATE, animation: { tracks: { focusX: 20, noiseWarp: 40, gradientAngle: 30 } } });
  assert.deepEqual(activeTracks(base), []);
  assert.deepEqual(activeTracks(selectFamily({ ...base, gradientEnabled: true }, 'noiseBands')).sort(), ['focusX', 'gradientAngle', 'noiseWarp']);
});

test('export handles empty selections, cancellation and deduplicated geometry', async () => {
  const disabled = normalizeState({ animation: { tracks: {} } });
  await assert.rejects(animatedSvg(disabled, () => {}), /смещением/);
  const state = normalizeState({ ...DEFAULT_STATE, seed: 'A<&"', animation: { tracks: { angle: 1 } } });
  const controller = new AbortController();
  await assert.rejects(animatedSvg(state, () => controller.abort(), controller.signal), { name: 'AbortError' });
  const updates: number[] = [];
  const svg = await (await animatedSvg(state, value => updates.push(value))).text();
  assert.equal(updates.at(-1), 100);
  assert.equal((svg.match(/<animateTransform /g) ?? []).length, 1);
  assert.equal((svg.match(/<metadata>/g) ?? []).length, 1);
  assert.ok(svg.includes('&lt;&amp;&quot;'));
  const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length);
});

test('boomerang returns along the same curve, repeat restarts from the configured base and easing changes intermediate frames', () => {
  const make = (mode: string, easing: string) => normalizeState({ animation: { tracks: { angle: 60 }, waveform: 'triangle', mode, easing } });
  const once = make('once', 'linear'), boom = make('boomerang', 'easeIn');
  assert.equal(once.animation.mode, 'repeat');
  assert.equal(sampleFrame(once, 10, 10).angle, 0);
  assert.equal(sampleFrame(once, 15, 10).angle, 30);
  assert.equal(sampleFrame(once, 5, 10).angle, 30);
  assert.equal(sampleFrame(make('repeat', 'easeIn'), 5, 10).angle, 15);
  assert.equal(sampleFrame(boom, 2, 8).angle, 15);
  assert.equal(sampleFrame(boom, 4, 8).angle, 60);
  assert.equal(sampleFrame(boom, 6, 8).angle, 15);
  assert.equal(sampleFrame(boom, 8, 8).angle, 0);
});

test('small signed offsets reach vector geometry at sub-unit precision', () => {
  const base = normalizeState({ weight: 50, animation: { tracks: { weight: -0.75, angle: -2 }, mode: 'boomerang', waveform: 'triangle' } });
  const states = Array.from({ length: 31 }, (_, i) => sampleFrame(base, i, 60));
  assert.equal(states[0], base);
  assert.equal(states.at(-1)!.weight, 49.25);
  assert.equal(new Set(states.map(s => s.angle)).size, 31);
  assert.equal(new Set(states.map(s => patternGeometry(s, 'motion').geometry)).size, 31);
  assert.equal(importRecipe(exportRecipe(base)).animation.tracks.weight, -0.75);
});
