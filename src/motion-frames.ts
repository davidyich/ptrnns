import type { PatternState } from './engine.ts';

// One backpressured frame per consumer. Transferring pixels avoids serializing
// SVG, encoding PNG and decoding an image between successive preview frames.
export class MotionFrames {
  private worker?: Worker;
  private base?: PatternState;
  private pending?: (bitmap: ImageBitmap | null) => void;
  private unavailable = false;

  render(base: PatternState, phase: number, width: number, height: number, preview = false): Promise<ImageBitmap | null> {
    if (this.unavailable || this.pending) return Promise.resolve(null);
    return new Promise(resolve => {
      this.pending = resolve;
      try {
        if (!this.worker) {
          this.worker = new Worker(new URL('./motion-raster-worker.ts', import.meta.url), { type: 'module' });
          const worker = this.worker;
          worker.onmessage = ({ data }) => {
            if (this.worker !== worker) { data.bitmap?.close(); return; }
            if (data.error) { this.unavailable = true; this.reset(); return; }
            const pending = this.pending; this.pending = undefined;
            if (pending) pending(data.bitmap); else data.bitmap.close();
          };
          worker.onerror = e => { e.preventDefault(); if (this.worker !== worker) return; this.unavailable = true; this.reset(); };
        }
        this.worker.postMessage({ base: this.base === base ? undefined : base, phase, width, height, preview });
        this.base = base;
      } catch { this.unavailable = true; this.reset(); }
    });
  }

  reset() {
    this.worker?.terminate(); this.worker = undefined; this.base = undefined;
    this.pending?.(null); this.pending = undefined;
  }
}
