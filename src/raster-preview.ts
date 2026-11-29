import { readVectorTree, type VectorNode } from './vector-tree.ts';

type Context = OffscreenCanvasRenderingContext2D;
type Draw = (ctx: Context) => void;
interface Paint { fill: string; stroke: string; width: number; rule: CanvasFillRule; cap: CanvasLineCap; join: CanvasLineJoin }

// Compile the engine's SVG vocabulary once. Referenced geometry shares Path2D
// objects, including dashed families with many copies of a single motif.
export function compileVectors(svg: string): Draw {
  const { root, ids } = readVectorTree(svg);
  const paths = new Map<string, Path2D>();
  function path(d: string) {
    let cached = paths.get(d);
    if (!cached) { cached = new Path2D(d); paths.set(d, cached); }
    return cached;
  }
  function compile(node: VectorNode, inherited: Paint): Draw | undefined {
    const { tag, attrs: a } = node;
    if (['defs', 'title', 'metadata'].includes(tag) || 'data-field' in a || 'data-paper' in a) return;
    const paint: Paint = {
      fill: a.fill ?? inherited.fill, stroke: a.stroke ?? inherited.stroke, width: Number(a['stroke-width'] ?? inherited.width),
      rule: (a['fill-rule'] ?? inherited.rule) as CanvasFillRule,
      cap: (a['stroke-linecap'] ?? inherited.cap) as CanvasLineCap, join: (a['stroke-linejoin'] ?? inherited.join) as CanvasLineJoin,
    };
    let draw: Draw;
    if (tag === 'path') {
      const shape = path(a.d);
      draw = ctx => {
        if (paint.fill !== 'none') { ctx.fillStyle = paint.fill; ctx.fill(shape, paint.rule); }
        if (paint.stroke !== 'none' && paint.width > 0) {
          ctx.strokeStyle = paint.stroke; ctx.lineWidth = paint.width; ctx.lineJoin = paint.join; ctx.lineCap = paint.cap; ctx.stroke(shape);
        }
      };
    } else if (tag === 'use') draw = compile(ids.get(a.href.slice(1))!, paint)!;
    else if (tag === 'g' || tag === 'svg') {
      const children = node.children.map(child => compile(child, paint)).filter((fn): fn is Draw => !!fn);
      draw = ctx => { for (const child of children) child(ctx); };
    } else throw new Error('Unsupported SVG element: ' + tag);
    if (!a.transform && !a['clip-path'] && a.opacity === undefined) return draw;
    const matrix = new DOMMatrix();
    for (const m of (a.transform ?? '').matchAll(/(\w+)\(([^)]*)\)/g)) {
      const [x, y, z] = m[2].trim().split(/[\s,]+/).map(Number);
      if (m[1] === 'translate') matrix.translateSelf(x, y ?? 0);
      else if (m[1] === 'scale') matrix.scaleSelf(x, y ?? x);
      else if (m[1] === 'rotate') matrix.translateSelf(y ?? 0, z ?? 0).rotateSelf(x).translateSelf(-(y ?? 0), -(z ?? 0));
      else throw new Error('Unsupported SVG transform');
    }
    const clip = a['clip-path'] ? new Path2D() : undefined;
    if (clip) for (const child of ids.get(a['clip-path'].slice(5, -1))!.children) clip.addPath(path(child.attrs.d));
    const opacity = Number(a.opacity ?? 1);
    return ctx => {
      ctx.save(); ctx.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f);
      if (clip) ctx.clip(clip);
      ctx.globalAlpha *= opacity; draw(ctx); ctx.restore();
    };
  }
  return compile(root, { fill: '#000000', stroke: 'none', width: 1, rule: 'nonzero', cap: 'butt', join: 'miter' })!;
}

export async function rasterPreview(svg: string, width: number, height: number, pixels: number): Promise<Blob> {
  const max = Math.max(width, height), w = 1000 * width / max, h = 1000 * height / max;
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(pixels * width / max)), Math.max(1, Math.round(pixels * height / max)));
  const ctx = canvas.getContext('2d')!;
  ctx.scale(canvas.width / w, canvas.height / h); ctx.miterLimit = 4;
  compileVectors(svg)(ctx);
  return canvas.convertToBlob({ type: 'image/png' });
}
