export const NOISE_BLENDS = ['mix', 'multiply', 'difference', 'screen'] as const;
export type NoiseBlend = typeof NOISE_BLENDS[number];
export interface NoiseSettings {
  noiseScale: number;
  noiseDetail: number;
  noiseMix: number;
  noiseWarp: number;
  noiseContrast: number;
  noiseBlend: NoiseBlend;
}

export const NOISE_DEFAULTS: NoiseSettings = {
  noiseScale: 3, noiseDetail: 3, noiseMix: 45, noiseWarp: 35, noiseContrast: 65, noiseBlend: 'mix',
};
export const NOISE_LIMITS = {
  noiseScale: [1, 12], noiseDetail: [1, 5], noiseMix: [0, 100], noiseWarp: [0, 100], noiseContrast: [0, 100],
} as const;
export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// Coordinate hashing gives a stable field independent of traversal order or canvas size.
export function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h;
}
export function cellRandom(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ seed;
  h = Math.imul(h ^ h >>> 13, 1274126177);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
}
const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
function noise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), u = smooth(x - ix), v = smooth(y - iy);
  const a = cellRandom(ix, iy, seed), b = cellRandom(ix + 1, iy, seed);
  const c = cellRandom(ix, iy + 1, seed), d = cellRandom(ix + 1, iy + 1, seed);
  return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
}
export function blendNoise(a: number, b: number, mix: number, mode: NoiseBlend): number {
  const combined = mode === 'multiply' ? a * b : mode === 'difference' ? Math.abs(a - b)
    : mode === 'screen' ? 1 - (1 - a) * (1 - b) : b;
  return a + (combined - a) * mix;
}

export function createNoiseField(settings: NoiseSettings, seed: string, phase = 0) {
  const key = hashSeed(seed), scale = settings.noiseScale / 1000;
  const mix = settings.noiseMix / 100, warp = settings.noiseWarp / 42;
  const gain = 1 + settings.noiseContrast / 18;
  const fractal = (x: number, y: number, salt: number) => {
    let sum = 0, amplitude = 1, total = 0;
    for (let octave = 0; octave < settings.noiseDetail; octave++) {
      const weight = amplitude * Math.min(1, settings.noiseDetail - octave);
      sum += noise(x, y, key ^ salt ^ octave * 7919) * weight;
      total += weight; amplitude *= 0.5; x = x * 2.03 + 17.1; y = y * 2.03 - 9.2;
    }
    return sum / total;
  };
  return (x: number, y: number): number => {
    let u = x * scale + phase * 2.7, v = y * scale - phase * 1.9;
    if (warp) {
      const dx = noise(u * 0.7 + 19, v * 0.7, key ^ 1337) - 0.5;
      const dy = noise(u * 0.7, v * 0.7 - 23, key ^ 7123) - 0.5;
      u += dx * warp; v += dy * warp;
    }
    const a = fractal(u, v, 0);
    const b = mix ? fractal(u * 0.71 - v * 0.83 + 37, u * 0.83 + v * 0.71 - 13, 0x51f2) : a;
    return clamp01(0.5 + (blendNoise(a, b, mix, settings.noiseBlend) - 0.5) * gain);
  };
}
