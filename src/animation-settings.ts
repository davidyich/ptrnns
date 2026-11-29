// Amplitudes use the same units as the corresponding inspector controls.
export const INITIAL_AMPLITUDES = {
  angle: 30, weight: 20, size: 25, phase: 25, distortion: 20, rhythm: 2, density: 3, chaos: 15,
  focusX: 25, focusY: 25, noiseScale: 2, noiseDetail: 1, noiseMix: 20, noiseWarp: 20,
  noiseContrast: 20, gradientAngle: 45, gradientStrength: 25, gradientMultiplier: 0.5,
} as const;
export type AnimationParameter = keyof typeof INITIAL_AMPLITUDES;
export const WAVEFORMS = { sine: 'Синусоида', triangle: 'Треугольник', pulse: 'Пульсация' } as const;
export const PLAYBACK_MODES = { loop: 'Цикл', boomerang: 'Бумеранг', repeat: 'Повтор' } as const;
export const EASINGS = { linear: 'Равномерно', easeIn: 'Разгон', easeOut: 'Замедление', easeInOut: 'Разгон и замедление' } as const;
export const SPEED_STEPS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];
export interface AnimationSettings {
  tracks: Partial<Record<AnimationParameter, number>>;
  waveform: keyof typeof WAVEFORMS;
  mode: keyof typeof PLAYBACK_MODES;
  easing: keyof typeof EASINGS;
  duration: number;
  speed: number;
  fps: number;
}
export const DEFAULT_ANIMATION: AnimationSettings = {
  tracks: { angle: INITIAL_AMPLITUDES.angle }, waveform: 'sine', mode: 'loop', easing: 'linear', duration: 4, speed: 1, fps: 60,
};
export const TIMING_LIMITS = { duration: [0.5, 30], speed: [0.25, 8] } as const;
export const FRAME_RATES = [6, 12, 24, 30, 60] as const;

function bounded(value: unknown, min: number, max: number, fallback: number, precision = 100) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.round(Math.max(min, Math.min(max, value)) * precision) / precision;
}

export function normalizeAnimation(input: unknown, limits: Record<AnimationParameter, readonly [number, number]>): AnimationSettings {
  const data = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const tracks: AnimationSettings['tracks'] = {};
  const source = data.tracks && typeof data.tracks === 'object' && !Array.isArray(data.tracks)
    ? data.tracks as Record<string, unknown> : DEFAULT_ANIMATION.tracks;
  for (const key of Object.keys(INITIAL_AMPLITUDES) as AnimationParameter[]) {
    if (!Object.hasOwn(source, key)) continue;
    const [min, max] = limits[key];
    tracks[key] = bounded(source[key], min - max, max - min, INITIAL_AMPLITUDES[key]);
  }
  return {
    tracks, waveform: typeof data.waveform === 'string' && Object.hasOwn(WAVEFORMS, data.waveform)
      ? data.waveform as AnimationSettings['waveform'] : DEFAULT_ANIMATION.waveform,
    mode: data.mode === 'once' ? 'repeat' : typeof data.mode === 'string' && Object.hasOwn(PLAYBACK_MODES, data.mode)
      ? data.mode as AnimationSettings['mode'] : DEFAULT_ANIMATION.mode,
    easing: typeof data.easing === 'string' && Object.hasOwn(EASINGS, data.easing)
      ? data.easing as AnimationSettings['easing'] : DEFAULT_ANIMATION.easing,
    duration: bounded(data.duration, ...TIMING_LIMITS.duration, DEFAULT_ANIMATION.duration),
    speed: bounded(data.speed, ...TIMING_LIMITS.speed, DEFAULT_ANIMATION.speed),
    fps: FRAME_RATES.find(rate => rate === data.fps) ?? DEFAULT_ANIMATION.fps,
  };
}
