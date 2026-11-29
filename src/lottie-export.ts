import svgpath from 'svgpath';
import { strToU8, zipSync } from 'fflate';
import { createSvgParts, type PatternState } from './engine.ts';
import { activeTracks, cycleSeconds, frameCount, canRotateGeometry, samplePosition, sampleFrame } from './animation.ts';
import { frameBounds } from './framing.ts';
import { readVectorTree, type VectorNode } from './vector-tree.ts';

type Point = [number, number];
type Item = Record<string, unknown>;
interface Path { v: Point[]; i: Point[]; o: Point[]; c: boolean }
const fixed = (k: unknown) => ({ a: 0, k });
const transform = (p = [0, 0], s = [100, 100], r = 0, a = [0, 0]) =>
  ({ p: fixed(p), a: fixed(a), s: fixed(s), r: fixed(r), o: fixed(100) });
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

function contours(d: string, matrix = '') {
  const paths: Path[] = [];
  let path: Path;
  const add = (x: number, y: number, incoming: Point = [0, 0]) => {
    path.v.push([x, y]); path.i.push(incoming); path.o.push([0, 0]);
  };
  svgpath(d).abs().unshort().unarc().transform(matrix).round(4).iterate((cmd, _index, x, y) => {
    switch (cmd[0]) {
      case 'M': path = { v: [], i: [], o: [], c: false }; paths.push(path); add(cmd[1], cmd[2]); break;
      case 'L': add(cmd[1], cmd[2]); break;
      case 'H': add(cmd[1], y); break;
      case 'V': add(x, cmd[1]); break;
      case 'C':
        path.o[path.o.length - 1] = [cmd[1] - x, cmd[2] - y];
        add(cmd[5], cmd[6], [cmd[3] - cmd[5], cmd[4] - cmd[6]]); break;
      case 'Q':
        path.o[path.o.length - 1] = [(cmd[1] - x) * 2 / 3, (cmd[2] - y) * 2 / 3];
        add(cmd[3], cmd[4], [(cmd[1] - cmd[3]) * 2 / 3, (cmd[2] - cmd[4]) * 2 / 3]); break;
      case 'Z': case 'z': path.c = true; break;
    }
  });
  return paths.filter(path => path.v.length > 1);
}

// Nested groups retain non-uniform strokes and SVG transform order.
function wrap(items: Item[], operations: string) {
  for (const op of Array.from(operations.matchAll(/(translate|scale|rotate)\(([^)]*)\)/g)).reverse()) {
    const [x, y, z] = op[2].trim().split(/[\s,]+/).map(Number);
    const tr = op[1] === 'scale' ? transform([0, 0], [100 * x, 100 * (y ?? x)])
      : op[1] === 'rotate' ? transform([y ?? 0, z ?? 0], [100, 100], x, [y ?? 0, z ?? 0])
      : transform([x, y ?? 0]);
    items = [{ ty: 'gr', it: [...items, { ty: 'tr', ...tr }] }];
  }
  return items;
}

function cellLayers(state: PatternState, count: number, fullRotation = false) {
  const { artwork } = createSvgParts(state, 'art', '', fullRotation);
  const { ids } = readVectorTree(artwork);
  const batches: { masks: Item[]; shapes: Item[] }[] = [];
  const scale = Math.max(state.width, state.height) / 1000;
  function visit(node: VectorNode, parent: Record<string, string>, operations: string, masks: Item[]) {
    const { attrs, tag } = node;
    if (tag === 'defs') return;
    const style = { ...parent, ...attrs };
    if (attrs.transform) operations += ' ' + attrs.transform;
    const clip = attrs['clip-path'];
    if (clip && clip !== 'url(#art-frame)') {
      const outline = ids.get(clip.slice(5, -1))!.children[0].attrs.d;
      masks = [...masks, { mode: masks.length ? 'i' : 'a', inv: false, pt: fixed(contours(outline, operations)[0]), o: fixed(100), x: fixed(0) }];
    }
    if (tag === 'use') return visit(ids.get(attrs.href.slice(1))!, style, operations, masks);
    if (tag === 'g') { for (const child of node.children) visit(child, style, operations, masks); return; }
    if (tag !== 'path') throw new Error('Unsupported vector element: ' + tag);
    const items: Item[] = contours(attrs.d).map(k => ({ ty: 'sh', ks: fixed(k) }));
    if (style.fill !== 'none') items.push({ ty: 'fl', c: fixed(rgb(style.fill)), o: fixed(100), r: style['fill-rule'] === 'evenodd' ? 2 : 1 });
    if (style.stroke !== 'none') items.push({ ty: 'st', c: fixed(rgb(style.stroke)), o: fixed(100),
      w: fixed(Number(style['stroke-width'] ?? 1)), lc: style['stroke-linecap'] === 'round' ? 2 : 1,
      lj: style['stroke-linejoin'] === 'round' ? 2 : 1, ml: 4 });
    let batch = batches.at(-1);
    if (!batch || batch.masks !== masks) { batch = { masks, shapes: [] }; batches.push(batch); }
    batch.shapes.push(...wrap(items, operations));
  }
  visit(ids.get('art-cell')!, { fill: '#000000', stroke: 'none' }, 'scale(' + scale + ')', []);
  return batches.reverse().map(({ shapes, masks }, ind) => ({
    ty: 4, ind: ind + 1, ks: transform(), shapes: shapes.reverse(), ip: 0, op: count, st: 0,
    ...(masks.length ? { hasMask: true, masksProperties: masks } : {}),
  }));
}

export async function exportLottie(base: PatternState, packaged: boolean, progress: (percent: number) => void, signal?: AbortSignal) {
  const keys = activeTracks(base);
  if (!keys.length) throw new Error('Добавьте параметр с ненулевым смещением.');
  const { width: w, height: h, animation } = base;
  const count = frameCount(animation), fr = count / cycleSeconds(animation);
  const rigid = keys.length === 1 && keys[0] === 'angle' && canRotateGeometry(base);
  const assets: string[] = [], cells: Item[] = [], known = new Map<string, string>();
  let bytes = 0;
  function asset(id: string, layers: Item[]) {
    const json = JSON.stringify({ id, w, h, layers });
    bytes += json.length;
    if (bytes > 64 * 1024 * 1024) throw new Error('Lottie превышает 64 МБ. Уменьшите частоту кадров или плотность.');
    assets.push(json);
  }
  const ref = (refId: string, ind: number, ip = 0, op = count, ks = transform()) =>
    ({ ty: 0, refId, ind, w, h, ks, ip, op, st: 0, sr: 1 });
  if (rigid) {
    const layers = cellLayers(base, count, true);
    const rotation = { a: 1, k: Array.from({ length: count + 1 }, (_, t) => ({
      t, s: [samplePosition(base, t / count, keys).angle - base.angle], o: { x: [0.33], y: [0.33] }, i: { x: [0.67], y: [0.67] },
    })) };
    const ks = { ...transform([w / 2, h / 2], [100, 100], 0, [w / 2, h / 2]), r: rotation };
    asset('cell', layers.map(layer => ({ ...layer, ks })));
  } else {
    let lastId = '';
    for (let i = 0; i < count; i++) {
      signal?.throwIfAborted();
      const frame = sampleFrame(base, i, count, keys), key = keys.map(k => frame[k]).join('/');
      let id = known.get(key);
      if (!id) {
        id = 'f' + known.size;
        asset(id, cellLayers(frame, count)); known.set(key, id);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      if (id !== lastId) { cells.push(ref(id, cells.length + 1, i, i + 1)); lastId = id; }
      else cells[cells.length - 1].op = i + 1;
      progress(Math.round((i + 1) / count * 95));
    }
    asset('cell', cells);
  }
  const view = frameBounds(base, w, h), zoom = w / view.width;
  const layers: Item[] = [];
  for (let y = Math.floor(view.y / h); y < Math.ceil((view.y + view.height) / h); y++) {
    for (let x = Math.floor(view.x / w); x < Math.ceil((view.x + view.width) / w); x++) {
      const mx = Math.abs(x % 2), my = Math.abs(y % 2);
      layers.push(ref('cell', layers.length + 1, 0, count, transform(
        [((x + mx) * w - view.x) * zoom, ((y + my) * h - view.y) * zoom],
        [(1 - 2 * mx) * zoom * 100, (1 - 2 * my) * zoom * 100])));
    }
  }
  if (!base.transparent) layers.push({ ty: 1, ind: layers.length + 1, sw: w, sh: h, sc: base.background, ks: transform(), ip: 0, op: count, st: 0 });
  const document = JSON.stringify({ v: '5.12.2', nm: base.family, w, h, fr, ip: 0, op: count, layers }).slice(0, -1);
  const json = new Blob([document, ',"assets":[', assets.join(','), ']}'], { type: 'application/json' });
  signal?.throwIfAborted();
  if (!packaged) { progress(100); return json; }
  const zip = zipSync({
    'manifest.json': strToU8(JSON.stringify({ version: '1.0', generator: 'PTRNNS', animations: [{ id: 'pattern', loop: true, speed: 1 }] })),
    'animations/pattern.json': new Uint8Array(await json.arrayBuffer()),
  }, { level: 6 });
  progress(100);
  return new Blob([new Uint8Array(zip)], { type: 'application/zip+dotlottie' });
}
