import { cellRandom, clamp01, createNoiseField, hashSeed } from './noise.ts';
import type { Geometry, Generator, PatternState } from './engine.ts';

const n = (v: number) => Number(v.toFixed(3));
const rect = (x: number, y: number, w: number, h = w) => `M${n(x)},${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`;
const ellipse = (x: number, y: number, rx: number, ry = rx) => `M${n(x - rx)},${n(y)}a${n(rx)},${n(ry)} 0 1 0 ${n(rx * 2)},0a${n(rx)},${n(ry)} 0 1 0 ${n(-rx * 2)},0Z`;
const cross = (x: number, y: number, r: number) => {
  const t = r * 0.26;
  return `M${n(x - t)},${n(y - r)}h${n(t * 2)}v${n(r - t)}h${n(r - t)}v${n(t * 2)}h${n(t - r)}v${n(r - t)}h${n(-t * 2)}v${n(t - r)}h${n(t - r)}v${n(-t * 2)}h${n(r - t)}Z`;
};
const MOTIFS: Record<PatternState['rasterShape'], (x: number, y: number, radius: number, field: number) => string> = {
  circle: (x, y, radius) => ellipse(x, y, radius),
  square: (x, y, radius) => rect(x - radius, y - radius, radius * 2),
  cross,
  diamond: (x, y, radius) => `M${n(x)},${n(y - radius)}l${n(radius)},${n(radius)}l${n(-radius)},${n(radius)}l${n(-radius)},${n(-radius)}Z`,
  ellipse: (x, y, radius, field) => ellipse(x, y, radius, radius * (0.45 + field * 0.45)),
};
const fill = (paths: string[], color: string) => paths.length ? `<path d="${paths.join('')}" fill="${color}" fill-rule="nonzero"/>` : '';
const stroke = (paths: string[], color: string, width: number) => paths.length ? `<path d="${paths.join('')}" fill="none" stroke="${color}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round"/>` : '';
const bayer = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];

function fieldFor(ctx: Geometry) {
  const sample = createNoiseField(ctx.s, ctx.s.seed, ctx.phase);
  return (x: number, y: number) => sample(x - ctx.focus[0] + Math.sin(y / 91) * ctx.s.chaos * 0.4, (y - ctx.focus[1]) * (0.5 + ctx.s.rhythm / 8));
}

type MotifWriter = (x: number, y: number, radius: number, field: number) => void;
type FieldCache = { samples?: Float64Array };

function raster(ctx: Geometry, mode: 'halftone' | 'dither' | 'glyphs' | 'blocks' | 'circuit', write?: MotifWriter, cache?: FieldCache): string {
  const { s, r, p, weightAt, distortionAt } = ctx;
  const sample = fieldFor(ctx), key = hashSeed(s.seed), motif = MOTIFS[s.rasterShape];
  // Density controls the lattice, noise scale controls the independent large forms.
  const pitch = p * (mode === 'blocks' ? 0.38 : 0.65);
  const extent = Math.ceil(r / pitch) + 1;
  const paths: string[] = [], outlines: string[] = [];
  const emit = write ?? ((x, y, radius, field) => { paths.push(motif(x, y, radius, field)); });
  const side = 2 * extent + 1;
  if (cache && !cache.samples && side * side <= 1_000_000) cache.samples = new Float64Array(side * side).fill(NaN);
  const samples = cache?.samples;
  const block = Math.max(4, Math.round(s.rhythm + 3));
  const rotation = s.angle * Math.PI / 180, cos = Math.cos(rotation), sin = Math.sin(rotation);
  for (let row = -extent; row <= extent; row++) {
    const y = row * pitch;
    for (let col = -extent; col <= extent; col++) {
      const x = col * pitch;
      // Skip motifs whose full envelope is outside the clip, including rotated canvases.
      if (!ctx.fullRotation && (Math.abs(x * cos - y * sin) > ctx.bounds[0] / 2 + pitch * 2 || Math.abs(x * sin + y * cos) > ctx.bounds[1] / 2 + pitch * 2)) continue;
      const index = (row + extent) * side + col + extent;
      let rawValue = samples?.[index];
      if (rawValue === undefined || Number.isNaN(rawValue)) {
        rawValue = sample(x, y);
        if (samples) samples[index] = rawValue;
      }
      let value = rawValue;
      const depth = clamp01(distortionAt(x, y) / 100);
      const ink = clamp01(weightAt(x, y) / 100);
      const wave = s.rasterField === 'wave' && mode !== 'circuit';
      const envelope = wave ? 0.5 + 0.5 * Math.sin(y / (145 + s.rhythm * 10) + rawValue * depth * 5 + ctx.phase * 3) : rawValue;
      if (wave) value = envelope;
      if (mode === 'blocks') {
        const bx = Math.floor(col / block), by = Math.floor(row / block);
        const ix = ((col % block) + block) % block, iy = ((row % block) + block) % block;
        if (ix === 0 || iy === 0) continue;
        const code = cellRandom(bx, by, key);
        const bit = cellRandom(Math.floor(ix / 2) + bx * 11, Math.floor(iy / 2) + by * 11, key);
        if (bit > 0.35 + code * 0.45 || value < 0.12 + depth * 0.12) continue;
        emit(x, y, pitch * 0.43 * ink * (1 - depth + depth * value), rawValue);
        continue;
      }
      if (mode === 'dither') {
        const threshold = (bayer[((row % 8 + 8) % 8) * 8 + ((col % 8 + 8) % 8)] + 0.5) / 64;
        value = 0.5 + (value - 0.5) * (0.2 + depth * 1.6);
        if (value * (0.3 + ink * 1.4) > threshold) emit(x, y, pitch / 2, rawValue);
        continue;
      }
      if (mode === 'glyphs' || mode === 'circuit') {
        const amount = clamp01((value - 0.18) * (1.1 + depth));
        const radius = pitch * 0.43 * ink;
        if (amount < 0.12) continue;
        const type = Math.floor(amount * 6 + cellRandom(Math.floor(col / 4), Math.floor(row / 4), key) * 2) % 6;
        if (mode === 'circuit') {
          if (cellRandom(col, row, key) > amount) continue;
          const side = radius * (0.3 + amount * 0.5);
          paths.push(rect(x - side, y - side, side * 2));
          if (amount > 0.5) outlines.push(rect(x - pitch * 0.44, y - pitch * 0.44, pitch * 0.88));
        } else if (type === 0) paths.push(ellipse(x, y, radius * 0.17));
        else if (type === 1) paths.push(cross(x, y, radius));
        else if (type === 2) outlines.push(ellipse(x, y, radius), ellipse(x, y, radius * 0.48));
        else if (type === 3) outlines.push(rect(x - radius, y - radius, radius * 2));
        else if (type === 4) paths.push(rect(x - radius, y - radius, radius * 0.7), rect(x + radius * 0.3, y - radius, radius * 0.7), rect(x - radius, y + radius * 0.3, radius * 0.7), rect(x + radius * 0.3, y + radius * 0.3, radius * 0.7));
        else outlines.push(`M${n(x - radius)},${n(y - radius)}l${n(radius * 2)},${n(radius * 2)}m0,${n(-radius * 2)}l${n(-radius * 2)},${n(radius * 2)}`);
        continue;
      }
      const radius = wave ? pitch * 0.53 * ink * Math.pow(envelope, 1.9) : pitch * 0.52 * ink * Math.sqrt(clamp01(1 - depth + value * depth));
      if (wave ? radius <= 0.04 : radius < 0.04) continue;
      emit(x + (wave ? (rawValue - 0.5) * pitch * depth : 0), y, radius, rawValue);
    }
  }
  if (mode === 'circuit') {
    const count = Math.max(4, Math.round(s.rhythm * 2));
    for (let i = 0; i < count; i++) {
      const y = -r + (i + 0.5) * r * 2 / count;
      const turn = (cellRandom(i, 0, key) - 0.5) * r;
      const dy = (cellRandom(i, 1, key) - 0.5) * r;
      const bend = Math.min(Math.abs(dy) / 2, pitch * 2), sign = Math.sign(dy);
      outlines.push(`M${n(-r)},${n(y)}H${n(turn - bend)}q${n(bend)},0 ${n(bend)},${n(sign * bend)}v${n(dy - sign * bend * 2)}q0,${n(sign * bend)} ${n(bend)},${n(sign * bend)}H${n(r)}`);
      for (let j = 0; j < 5; j++) {
        const x = -r + j * r * 0.4;
        paths.push(`M${n(x)},${n(y - pitch * 0.1)}l${n(pitch * 0.25)},${n(pitch * 0.1)}l${n(-pitch * 0.25)},${n(pitch * 0.1)}Z`);
      }
    }
  }
  return fill(paths, s.foreground) + stroke(outlines, s.foreground, pitch * (mode === 'circuit' ? 0.035 : 0.075));
}

// Send moving motifs straight to a canvas path, using the same grid, field and
// envelopes as SVG export. Static lattice samples survive changes in ink size.
export function rasterMotionPaths(ctx: Geometry, cache?: FieldCache) {
  // Small local batches avoid tessellating thousands of disconnected curves as
  // a single screen-sized fill on software-backed canvases.
  const paths: Path2D[] = [];
  let path: Path2D, count = 0;
  const shape = ctx.s.rasterShape;
  const polygon = shape === 'cross' || shape === 'diamond' ? new Path2D(MOTIFS[shape](0, 0, 1, 0)) : undefined;
  const transform = new DOMMatrix();
  raster(ctx, ctx.s.rasterMode, (x, y, radius, field) => {
    if (count++ % 24 === 0) { path = new Path2D(); paths.push(path); }
    if (polygon) {
      transform.a = transform.d = radius; transform.e = x; transform.f = y;
      path.addPath(polygon, transform);
    } else if (shape === 'square') path.rect(x - radius, y - radius, radius * 2, radius * 2);
    else {
      path.moveTo(x + radius, y);
      path.ellipse(x, y, radius, shape === 'ellipse' ? radius * (0.45 + field * 0.45) : radius, 0, 0, 2 * Math.PI);
      path.closePath();
    }
  }, cache);
  return paths;
}

const noiseBands: Generator = ctx => {
  const { s, r, p, weightAt, distortionAt } = ctx, field = fieldFor(ctx);
  const paths: string[] = [];
  const extent = Math.ceil(r / p) + 4;
  const samples = 180;
  for (let row = -extent; row <= extent; row++) {
    const base = row * p, top: string[] = [], bottom: string[] = [];
    for (let j = 0; j <= samples; j++) {
      const x = -r + j / samples * r * 2;
      const wave = Math.sin(x / (140 + s.rhythm * 8) + ctx.phase * 6) * 0.25;
      const y = base + (field(x, base) - 0.5 + wave) * p * distortionAt(x, base) / 24;
      const width = p * clamp01(weightAt(x, base) / 100) * (0.55 + field(x + 67, base) * 0.45);
      top.push(`${n(x)},${n(y - width / 2)}`); bottom.push(`${n(x)},${n(y + width / 2)}`);
    }
    paths.push(`M${top.join('L')}L${bottom.reverse().join('L')}Z`);
  }
  return fill(paths, s.foreground);
};

export const noiseLines: Generator = ctx => {
  const { s, r, p, weightAt, distortionAt } = ctx, sample = fieldFor(ctx);
  const paths: string[] = [], pitch = p * 0.5, segment = 1000 / (s.rhythm * 2);
  for (let row = -Math.ceil(r / pitch); row <= Math.ceil(r / pitch); row++) {
    const y = row * pitch;
    for (let x = -r; x < r; x += segment) {
      const amount = sample(x, y), depth = clamp01(distortionAt(x, y) / 100);
      const width = pitch * clamp01(weightAt(x, y) / 100) * (1 - depth + amount * depth);
      if (width > 0.03) paths.push(rect(x, y - width / 2, Math.min(segment, r - x), width));
    }
  }
  return fill(paths, s.foreground);
};

const lightning: Generator = ctx => {
  const { s, r, p, weightAt, distortionAt } = ctx, sample = fieldFor(ctx), paths: string[] = [];
  const pitch = p * 0.93, rowHeight = pitch * Math.sqrt(3) / 2;
  const key = hashSeed(s.seed);
  const cols = Math.ceil(r / pitch) + 1, rows = Math.ceil(r / rowHeight) + 1;
  const angle = s.angle * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  for (let row = -rows; row <= rows; row++) {
    for (let col = -cols; col <= cols; col++) {
      const x = (col + (row & 1) * 0.5) * pitch, y = row * rowHeight;
      if (!ctx.fullRotation && (Math.abs(x * cos - y * sin) > ctx.bounds[0] / 2 + pitch ||
          Math.abs(x * sin + y * cos) > ctx.bounds[1] / 2 + pitch)) continue;
      const field = sample(x, y);
      const turn = cellRandom(col, row, key) * Math.PI * 2 + (field - 0.5) * Math.PI;
      const scale = pitch * (0.9 + 0.2 * field);
      const dx = scale * Math.cos(turn), dy = scale * Math.sin(turn);
      const width = Math.sqrt(clamp01(weightAt(x, y) / 100));
      const bend = 0.12 + 0.32 * clamp01(distortionAt(x, y) / 100);
      // The two shoulders stay on opposite sides of the waist at every bend.
      const points = [[bend, -0.58], [-0.52, 0.09], [-0.08, 0.09],
        [-bend, 0.58], [0.52, -0.09], [0.08, -0.09]];
      paths.push('M' + points.map(([u, v]) =>
        `${n(x + u * width * dx - v * dy)},${n(y + u * width * dy + v * dx)}`
      ).join('L') + 'Z');
    }
  }
  return fill(paths, s.foreground);
};

export const NOISE_GENERATORS = {
  noiseBands, noiseHalftone: (ctx: Geometry) => raster(ctx, ctx.s.rasterMode),
  circuitBoard: (ctx: Geometry) => raster(ctx, 'circuit'), lightning,
};
