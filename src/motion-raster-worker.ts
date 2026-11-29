import { activeTracks, canRotateGeometry, samplePosition } from './animation.ts';
import { rasterMotionPaths } from './noise-patterns.ts';
import { patternContext, patternGeometry, type PatternState } from './engine.ts';
import { frameBounds } from './framing.ts';
import { compileVectors } from './raster-preview.ts';

let base: PatternState, keys: ReturnType<typeof activeTracks>, geometryKeys: typeof keys;
let geometryKey: string | undefined, draw: ReturnType<typeof compileVectors>;
let fullRotation = false, denseRotation = false;
let fieldCache: { samples?: Float64Array } | undefined;
let rotationTexture: OffscreenCanvas | undefined;
let surface: OffscreenCanvas, cell: OffscreenCanvas, atlas: OffscreenCanvas;

function sized(canvas: OffscreenCanvas | undefined, w: number, h: number) {
  return canvas?.width === w && canvas.height === h ? canvas : new OffscreenCanvas(w, h);
}

self.onmessage = ({ data }) => {
  try {
    if (data.base) {
      base = data.base; keys = activeTracks(base);
      // The angle is applied to cached local paths unless a generator uses it
      // internally for a focus, gradient or viewport-dependent geometry.
      fullRotation = keys.includes('angle') && canRotateGeometry(base) && !keys.some(k => k === 'focusX' || k === 'focusY');
      geometryKeys = fullRotation ? keys.filter(k => k !== 'angle') : keys;
      // These tracks only change the ink drawn over the existing noise lattice.
      fieldCache = geometryKeys.every(k => ['weight', 'distortion', 'gradientAngle', 'gradientStrength', 'gradientMultiplier'].includes(k)) ? {} : undefined;
      geometryKey = undefined;
    }
    const frame = samplePosition(base, data.phase, keys);
    const key = geometryKeys.map(k => frame[k]).join('/');
    if (key !== geometryKey) {
      if (data.preview && frame.family === 'noiseHalftone' && frame.rasterMode !== 'glyphs') {
        const { context } = patternContext(frame, 'motion', fullRotation);
        const paths = rasterMotionPaths(context, fieldCache);
        draw = ctx => { ctx.fillStyle = frame.foreground; for (const path of paths) ctx.fill(path); };
        denseRotation = fullRotation && !geometryKeys.length;
      } else {
        const geometry = patternGeometry(frame, 'motion', fullRotation).geometry;
        draw = compileVectors(geometry);
        denseRotation = fullRotation && !geometryKeys.length && geometry.length > 80_000;
      }
      rotationTexture = undefined;
      geometryKey = key;
    }
    const unit = 1000 / Math.max(base.width, base.height);
    const w = base.width * unit, h = base.height * unit;
    const view = frameBounds(base, w, h);
    surface = sized(surface, data.width, data.height);
    const ctx = surface.getContext('2d')!;
    ctx.resetTransform(); ctx.clearRect(0, 0, surface.width, surface.height);
    if (!base.transparent) { ctx.fillStyle = base.background; ctx.fillRect(0, 0, surface.width, surface.height); }
    const sx = surface.width / view.width, sy = surface.height / view.height;
    ctx.setTransform(sx, 0, 0, sy, -view.x * sx, -view.y * sy);
    // A dense rigid preview needs one overscanned texture for every orientation.
    // Export continues to sample the actual vector paths at output resolution.
    const diameter = Math.hypot(w, h) + 4;
    const textureSide = Math.ceil(diameter * Math.max(sx, sy) * 1.25);
    if (data.preview && denseRotation && textureSide <= 2304 && rotationTexture?.width !== textureSide) {
      rotationTexture = sized(undefined, textureSide, textureSide);
      const ink = rotationTexture.getContext('2d')!;
      ink.translate(textureSide / 2, textureSide / 2); ink.scale(textureSide / diameter, textureSide / diameter);
      ink.miterLimit = 4; draw(ink);
    }
    const paint = (target: OffscreenCanvasRenderingContext2D) => {
      target.translate(w / 2, h / 2); target.rotate(frame.angle * Math.PI / 180); target.miterLimit = 4;
      if (data.preview && rotationTexture?.width === textureSide) target.drawImage(rotationTexture, -diameter / 2, -diameter / 2, diameter, diameter);
      else draw(target);
    };
    const inside = view.x >= -1e-8 && view.y >= -1e-8 && view.x + view.width <= w + 1e-8 && view.y + view.height <= h + 1e-8;
    if (inside) { ctx.save(); paint(ctx); ctx.restore(); }
    else {
      const cw = Math.max(1, Math.round(w * sx)), ch = Math.max(1, Math.round(h * sy));
      if (cw * ch <= 2_097_152 && Math.max(cw, ch) <= 4096) {
        cell = sized(cell, cw, ch); atlas = sized(atlas, cw * 2, ch * 2);
        const tile = cell.getContext('2d')!;
        tile.resetTransform(); tile.clearRect(0, 0, cw, ch); tile.scale(cw / w, ch / h); paint(tile);
        const mirror = atlas.getContext('2d')!;
        mirror.resetTransform(); mirror.clearRect(0, 0, atlas.width, atlas.height);
        for (const flipY of [false, true]) for (const flipX of [false, true]) {
          mirror.setTransform(flipX ? -1 : 1, 0, 0, flipY ? -1 : 1, flipX ? 2 * cw : 0, flipY ? 2 * ch : 0);
          mirror.drawImage(cell, 0, 0);
        }
        const pattern = ctx.createPattern(atlas, 'repeat')!;
        pattern.setTransform(new DOMMatrix().scaleSelf(w / cw, h / ch));
        ctx.fillStyle = pattern; ctx.fillRect(view.x, view.y, view.width, view.height);
      } else {
        // At high zoom draw just the visible area, without allocating a giant tile.
        for (let y = Math.floor(view.y / h); y < Math.ceil((view.y + view.height) / h); y++) {
          for (let x = Math.floor(view.x / w); x < Math.ceil((view.x + view.width) / w); x++) {
            const fx = Math.abs(x % 2), fy = Math.abs(y % 2);
            ctx.save(); ctx.translate((x + fx) * w, (y + fy) * h); ctx.scale(1 - 2 * fx, 1 - 2 * fy);
            ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); paint(ctx); ctx.restore();
          }
        }
      }
    }
    const bitmap = surface.transferToImageBitmap();
    self.postMessage({ bitmap }, { transfer: [bitmap] });
  } catch (error) { self.postMessage({ error: String(error) }); }
};
