import { VALUE_LIMITS, familyForState, isCountParameter, type PatternState } from './engine.ts';
import type { AnimationParameter, AnimationSettings } from './animation-settings.ts';

export function animationParameters(state: PatternState) {
  const family = familyForState(state);
  const names: Partial<Record<AnimationParameter, string>> = {
    angle: 'Поворот, °', weight: 'Толщина, %', size: 'Размер элемента, %', phase: 'Фаза, %',
    distortion: family.controls[0] + ', %', rhythm: family.controls[1], density: 'Плотность', chaos: 'Хаос, %',
  };
  if (family.focus) Object.assign(names, { focusX: 'Фокус X, %', focusY: 'Фокус Y, %' });
  if (family.noise) Object.assign(names, { noiseScale: 'Масштаб шума', noiseDetail: 'Слои детализации', noiseMix: 'Второе поле, %', noiseWarp: 'Деформация поля, %', noiseContrast: 'Контраст поля, %' });
  if (state.gradientEnabled) Object.assign(names, { gradientAngle: 'Угол градиента, °', gradientStrength: 'Сила градиента, %', gradientMultiplier: 'Множитель градиента, ×' });
  return names;
}

export function trackEndpoint(base: PatternState, key: AnimationParameter, delta: number) {
  const [min, max] = VALUE_LIMITS[key];
  const lower = key === 'density' && base.family === 'lineGenerator' ? 2 : min;
  const value = Math.min(max, Math.max(lower, base[key] + delta));
  return isCountParameter(base.family, key) ? Math.round(value) : value;
}

export function activeTracks(state: PatternState) {
  const available = animationParameters(state);
  return (Object.keys(state.animation.tracks) as AnimationParameter[]).filter(key =>
    available[key] && trackEndpoint(state, key, state.animation.tracks[key]!) !== state[key]);
}

export const cycleSeconds = (settings: AnimationSettings) => settings.duration / settings.speed;

export function frameCount(settings: AnimationSettings) {
  // Even the shortest loop needs enough samples to show both sides of a wave.
  return Math.max(4, Math.round(cycleSeconds(settings) * settings.fps));
}

function ease(t: number, easing: AnimationSettings['easing']) {
  switch (easing) {
    case 'easeIn': return t * t;
    case 'easeOut': return 1 - (1 - t) ** 2;
    case 'easeInOut': return t * t * (3 - 2 * t);
    default: return t;
  }
}

// Rotation can reuse the mounted paths when it changes neither gradients,
// focus coordinates nor the generator's angle-dependent viewport culling.
export function canRotateGeometry(base: PatternState) {
  return !base.gradientEnabled && !base.focusX && !base.focusY;
}

export function hasRigidRotation(base: PatternState) {
  return canRotateGeometry(base) &&
    !['noiseHalftone', 'circuitBoard', 'lightning'].includes(base.family);
}

// Phase is measured from the configured pattern. The sign of each offset
// selects the direction; clipping the endpoint avoids a hold against a limit.
export function samplePosition(base: PatternState, phase: number, keys = activeTracks(base)): PatternState {
  if (!phase || !keys.length) return base;
  const { mode, easing, waveform } = base.animation;
  let t: number;
  if (mode === 'loop') {
    const clock = ease(phase, easing);
    t = waveform === 'triangle' ? 1 - Math.abs(2 * clock - 1) : (1 - Math.cos(2 * Math.PI * clock)) / 2;
    if (waveform === 'pulse') t *= t;
  } else {
    const leg = ease(mode === 'boomerang' ? 1 - Math.abs(2 * phase - 1) : phase, easing);
    t = waveform === 'triangle' ? leg : waveform === 'pulse' ? (1 - Math.cos(Math.PI * leg)) / 2 : Math.sin(leg * Math.PI / 2);
  }
  const frame = { ...base };
  for (const key of keys) {
    const end = trackEndpoint(base, key, base.animation.tracks[key]!);
    const value = base[key] + (end - base[key]) * t;
    const discrete = isCountParameter(base.family, key);
    frame[key] = discrete ? Math.round(value) : Math.round(value * 1e6) / 1e6;
  }
  return frame;
}

export function sampleFrame(base: PatternState, index: number, count = frameCount(base.animation), keys = activeTracks(base)) {
  return samplePosition(base, ((index % count) + count) % count / count, keys);
}
