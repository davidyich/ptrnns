import type { Generator, Geometry, PatternState, Point } from './engine.ts';
import { strokeOutline, xy } from './paths.ts';

const TAU = Math.PI * 2;
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Each mode describes one continuous gesture in coordinates relative to the frame.
function trajectory(shape: PatternState['lineShape'], t: number, turns: number, phase: number, bend: number): Point {
  const a = TAU * t;
  const orbit = a * turns + phase;
  switch (shape) {
    case 'wave':
      return [t - 0.5, bend * (0.33 * Math.sin(orbit) + 0.12 * Math.cos(orbit * 1.7 + phase))];
    case 'ribbon': {
      const twist = Math.sin(orbit / 2) * Math.PI;
      return [t - 0.5 + 0.16 * bend * Math.sin(orbit + phase), bend * (0.31 * Math.sin(twist) + 0.09 * Math.cos(orbit + a))];
    }
    case 'loops':
      return [0.38 * Math.cos(a * 0.73 + phase) + bend * 0.28 * Math.cos(orbit),
        0.38 * Math.sin(a * 0.73 + phase) + bend * 0.25 * Math.sin(orbit)];
    case 'spiral': {
      const radius = 0.07 + 0.52 * t;
      const twist = orbit + bend * 1.4 * Math.sin(a * 1.5);
      return [radius * Math.cos(twist) + bend * 0.12 * Math.sin(a * 3 + phase),
        radius * Math.sin(twist) + bend * 0.14 * Math.cos(a * 2.5 - phase)];
    }
    case 'organic': {
      const radius = 0.29 + 0.2 * t;
      return [radius * Math.cos(a + phase) + bend * (0.23 * Math.sin(orbit + phase) + 0.11 * Math.sin(orbit * 1.7)),
        radius * Math.sin(a + phase) + bend * (0.27 * Math.cos(orbit * 0.8) + 0.12 * Math.cos(orbit * 1.45 - phase))];
    }
  }
}

function anchors({ s, bounds: [w, h], focus, distortionAt, phase, rand, r }: Geometry) {
  const points: Point[] = [];
  const count = s.density;
  const angle = phase * TAU;
  const scale = s.size / 100;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const initial = trajectory(s.lineShape, t, s.rhythm, angle, s.distortion / 100);
    const bend = distortionAt(focus[0] + initial[0] * w * scale, focus[1] + initial[1] * h * scale) / 100;
    const [x, y] = trajectory(s.lineShape, t, s.rhythm, angle, bend);
    const jitter = s.chaos / 700;
    points.push([focus[0] + w * scale * (x + (rand() - 0.5) * jitter), focus[1] + h * scale * (y + (rand() - 0.5) * jitter)]);
  }

  if (s.lineEnds === 'bleed') {
    // Carry the end tangents beyond even a rotated frame without moving the inner anchors.
    const extend = (end: Point, neighbor: Point): Point => {
      const dx = end[0] - neighbor[0], dy = end[1] - neighbor[1];
      const length = Math.hypot(dx, dy) || 1;
      const reach = r * 1.2 + Math.hypot(...end);
      return [end[0] + reach * dx / length, end[1] + reach * dy / length];
    };
    points.unshift(extend(points[0], points[1]));
    points.push(extend(points.at(-1)!, points.at(-2)!));
  }
  return points;
}

// Only variable-width strokes need samples to build their outline.
function spline(knots: Point[], smoothness: number, variableWidth: boolean) {
  const samples = [knots[0]];
  const maxSteps = Math.min(96, Math.floor(1400 / (knots.length - 1)));
  let d = 'M' + xy(knots[0]);
  const handle = (at: Point, previous: Point, next: Point, span: number): Point => {
    const length = distance(previous, next) || 1;
    const amount = smoothness / 100 * span * 0.47 / length;
    return [at[0] + (next[0] - previous[0]) * amount, at[1] + (next[1] - previous[1]) * amount];
  };
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1], b = knots[i], span = distance(a, b);
    const c = handle(a, knots[i - 2] ?? a, b, span);
    const e = handle(b, knots[i + 1] ?? b, a, span);
    if (!variableWidth) {
      d += 'C' + xy(c) + ' ' + xy(e) + ' ' + xy(b);
      continue;
    }
    // Cubic interpolation error is bounded by max |B″| / (8 · steps²).
    const acceleration = (p: Point, q: Point, r: Point) => 6 * Math.hypot(p[0] - 2 * q[0] + r[0], p[1] - 2 * q[1] + r[1]);
    const curvature = Math.max(acceleration(a, c, e), acceleration(c, e, b));
    const steps = Math.min(maxSteps, Math.max(2, Math.ceil(span / 36), Math.ceil(Math.sqrt(curvature / 1.6))));
    for (let j = 1; j <= steps; j++) {
      const t = j / steps, u = 1 - t;
      const axis = (k: 0 | 1) => u ** 3 * a[k] + 3 * u * u * t * c[k] + 3 * u * t * t * e[k] + t ** 3 * b[k];
      samples.push([axis(0), axis(1)]);
    }
  }
  return { d, samples };
}

export const lineGenerator: Generator = ctx => {
  const { s, weightAt, weightGradient } = ctx;
  const { d, samples } = spline(anchors(ctx), s.lineSmoothness, weightGradient);
  const widthAt = (x: number, y: number) => weightAt(x, y) * 0.48;
  if (weightGradient) return `<path d="${strokeOutline(samples, widthAt, 'round')}" fill="${s.foreground}"/>`;
  return `<path d="${d}" fill="none" stroke="${s.foreground}" stroke-width="${widthAt(0, 0)}" stroke-linecap="round" stroke-linejoin="round"/>`;
};
