import type { Point } from './engine.ts';

const n = (value: number) => Number(value.toFixed(3));
export const xy = (p: Point) => `${n(p[0])},${n(p[1])}`;
export const line = (points: Point[], close = false) => `M${points.map(xy).join('L')}${close ? 'Z' : ''}`;

export function strokeOutline(points: Point[], widthAt: (x: number, y: number) => number, ends: 'butt' | 'closed' | 'round' = 'butt'): string {
  const closed = ends === 'closed';
  const left: Point[] = [], right: Point[] = [];
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i];
    const before = points[i - 1] ?? (closed ? points.at(-1)! : points[i]);
    const after = points[i + 1] ?? (closed ? points[0] : points[i]);
    const dx = after[0] - before[0], dy = after[1] - before[1];
    const offset = widthAt(x, y) / (2 * (Math.hypot(dx, dy) || 1));
    left.push([x - dy * offset, y + dx * offset]);
    right.push([x + dy * offset, y - dx * offset]);
  }
  right.reverse();
  if (ends === 'round') {
    const cap = (p: Point, dest: Point) => {
      const radius = n(widthAt(...p) / 2);
      return `A${radius},${radius} 0 0 0 ${xy(dest)}`;
    };
    return line(left) + cap(points.at(-1)!, right[0]) + right.slice(1).map(p => 'L' + xy(p)).join('') + cap(points[0], left[0]) + 'Z';
  }
  return closed ? line(left, true) + line(right, true) : line([...left, ...right], true);
}
