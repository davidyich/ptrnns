import { createSvg } from './engine.ts';
import type { PatternState } from './engine.ts';
import { rasterPreview } from './raster-preview.ts';

self.onmessage = async (event: MessageEvent<{ id: number; state: PatternState; pixels?: number }>) => {
  const { id, state, pixels } = event.data;
  try {
    const start = performance.now();
    const svg = createSvg(state, 'art');
    const paths = (svg.match(/<path /g) || []).length;
    if (pixels && (paths > 800 || svg.length > 250_000) && typeof OffscreenCanvas !== 'undefined' && typeof Path2D !== 'undefined') {
      try {
        const bitmap = await rasterPreview(svg, state.width, state.height, pixels);
        self.postMessage({ id, svg: '', bitmap, paths, elapsed: performance.now() - start });
        return;
      } catch { /* Preserve the exact SVG when a platform lacks a required canvas feature. */ }
    }
    self.postMessage({ id, svg, paths, elapsed: performance.now() - start });
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : 'Не удалось построить рисунок.' });
  }
};
