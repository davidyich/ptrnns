import { createSvg, type PatternState } from './engine.ts';

export interface RenderResult { svg: string; elapsed: number; paths?: number; bitmap?: Blob }
interface Task {
  id: number; key: string; state: PatternState; priority: number;
  resolve: (result: RenderResult | null) => void;
  reject: (error: Error) => void;
  stale: boolean;
  pixels?: number;
}

// One active job, one pending job per consumer. Input never queues a backlog of frames.
export class RenderQueue {
  private worker: Worker | null = null;
  private fallback = false;
  private timer = 0;
  private serial = 0;
  private active: Task | null = null;
  private pending = new Map<string, Task>();
  private paused = false;

  request(key: string, state: PatternState, priority = 0, pixels?: number): Promise<RenderResult | null> {
    this.cancel(key);
    return new Promise((resolve, reject) => {
      this.pending.set(key, { id: ++this.serial, key, state, priority, pixels, resolve, reject, stale: false });
      this.pump();
    });
  }

  cancel(key: string) {
    const pending = this.pending.get(key);
    if (pending) { pending.resolve(null); this.pending.delete(key); }
    if (this.active?.key === key) { this.active.stale = true; this.active.resolve(null); }
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      // Stop CPU work immediately when the tab is hidden; retain only the latest jobs.
      this.worker?.terminate(); this.worker = null;
      clearTimeout(this.timer);
      if (this.active && !this.active.stale) this.pending.set(this.active.key, this.active);
      this.active = null;
    } else this.pump();
  }

  private complete(result: RenderResult | null, error?: string) {
    const task = this.active;
    this.active = null;
    if (task && !task.stale) {
      if (error) task.reject(new Error(error)); else task.resolve(result);
    }
    this.pump();
  }

  private pump() {
    if (this.paused || this.active || !this.pending.size) return;
    const next = [...this.pending.values()].sort((a, b) => b.priority - a.priority || a.id - b.id)[0];
    this.pending.delete(next.key); this.active = next;
    if (!this.worker && !this.fallback) {
      try {
        const worker = new Worker(new URL('./render-worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }) => {
          if (data.id === this.active?.id) this.complete(data.error ? null : data, data.error);
        };
        worker.onerror = event => {
          event.preventDefault(); worker.terminate(); this.worker = null; this.fallback = true;
          const task = this.active; this.active = null;
          if (task && !task.stale) this.pending.set(task.key, task);
          this.pump();
        };
        this.worker = worker;
      } catch { this.fallback = true; }
    }
    if (this.worker) this.worker.postMessage({ id: next.id, state: next.state, pixels: next.pixels });
    else this.timer = window.setTimeout(() => {
      if (next !== this.active) return;
      try {
        const start = performance.now();
        this.complete({ svg: createSvg(next.state, 'art'), elapsed: performance.now() - start });
      } catch (error) { this.complete(null, String(error)); }
    }, 0);
  }
}

// Small, byte-bounded cache. Only thumbnail strings are retained, never full dense renders.
export class PreviewCache {
  private entries = new Map<string, string>();
  private bytes = 0;
  private maxBytes: number;
  private maxEntries: number;
  constructor(maxBytes = 4_000_000, maxEntries = 32) { this.maxBytes = maxBytes; this.maxEntries = maxEntries; }
  get(key: string) {
    const value = this.entries.get(key);
    if (value !== undefined) { this.entries.delete(key); this.entries.set(key, value); }
    return value;
  }
  set(key: string, value: string) {
    const old = this.entries.get(key);
    if (old !== undefined) { this.entries.delete(key); this.bytes -= old.length * 2; }
    if (value.length * 2 > this.maxBytes) return;
    this.entries.set(key, value); this.bytes += value.length * 2;
    while (this.bytes > this.maxBytes || this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value!;
      this.bytes -= this.entries.get(oldest)!.length * 2; this.entries.delete(oldest);
    }
  }
}
