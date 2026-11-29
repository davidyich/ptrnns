import { createSvgParts, type PatternState } from './engine.ts';
import { activeTracks, cycleSeconds, frameCount, canRotateGeometry, samplePosition, sampleFrame } from './animation.ts';

interface Exposure { index: number; visible: boolean }

function visibilityAnimation(changes: Exposure[], count: number, duration: number) {
  if (changes.length === 1) return '';
  const values = changes.map(change => change.visible ? 'inline' : 'none');
  const times = changes.map(change => Number((change.index / count).toFixed(8)));
  // The last key holds until the boundary, where the first frame takes over again.
  return `<animate attributeName="display" calcMode="discrete" values="${[...values, values.at(-1)].join(';')}" keyTimes="${[...times, 1].join(';')}" dur="${duration}s" repeatCount="indefinite" fill="freeze"/>`;
}

export async function animatedSvg(base: PatternState, progress: (percent: number) => void, signal?: AbortSignal) {
  const keys = activeTracks(base);
  if (!keys.length) throw new Error('Добавьте параметр с ненулевым смещением.');
  const count = frameCount(base.animation);
  if (keys.length === 1 && keys[0] === 'angle' && canRotateGeometry(base)) {
    const values = Array.from({ length: count + 1 }, (_, i) => samplePosition(base, i / count, keys).angle - base.angle);
    const motion = `<animateTransform attributeName="transform" type="rotate" additive="sum" calcMode="linear" values="${values.join(';')}" dur="${cycleSeconds(base.animation)}s" repeatCount="indefinite"/>`;
    signal?.throwIfAborted();
    const { header, artwork } = createSvgParts(base, 'motion', motion, true);
    const blob = new Blob([header, artwork, '</svg>'], { type: 'image/svg+xml;charset=utf-8' });
    if (blob.size > 64 * 1024 * 1024) throw new Error('SVG превышает 64 МБ. Уменьшите частоту кадров, длительность или плотность рисунка.');
    progress(100); signal?.throwIfAborted();
    return blob;
  }
  const frames = new Map<string, { state: PatternState; changes: Exposure[] }>();
  let previous: ReturnType<typeof frames.get>;
  for (let i = 0; i < count; i++) {
    const state = sampleFrame(base, i, count, keys);
    const key = keys.map(key => state[key]).join('/');
    let frame = frames.get(key);
    if (!frame) {
      frame = { state, changes: [{ index: 0, visible: i === 0 }] };
      frames.set(key, frame);
    }
    if (previous && previous !== frame) {
      previous.changes.push({ index: i, visible: false });
      frame.changes.push({ index: i, visible: true });
    }
    previous = frame;
  }
  const parts: BlobPart[] = ['<?xml version="1.0" encoding="UTF-8"?>\n'];
  let bytes = 0, index = 0;
  for (const { state, changes } of frames.values()) {
    // Yield between unique frames for responsive fallback rendering and cancellation.
    await new Promise(resolve => setTimeout(resolve, 0));
    signal?.throwIfAborted();
    const { header, artwork } = createSvgParts(state, 'motion-' + index);
    if (index === 0) parts.push(header);
    const animation = visibilityAnimation(changes, count, cycleSeconds(base.animation));
    const group = new Blob([`<g display="${index === 0 ? 'inline' : 'none'}">`, animation, artwork, '</g>']);
    bytes += group.size;
    if (bytes > 64 * 1024 * 1024) throw new Error('SVG превышает 64 МБ. Уменьшите частоту кадров, длительность или плотность рисунка.');
    parts.push(group);
    progress(Math.round(100 * ++index / frames.size));
  }
  parts.push('</svg>');
  return new Blob(parts, { type: 'image/svg+xml;charset=utf-8' });
}
