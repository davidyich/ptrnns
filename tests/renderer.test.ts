import test from 'node:test';
import assert from 'node:assert/strict';
import { RenderQueue, PreviewCache } from '../src/renderer.ts';
import { DEFAULT_STATE } from '../src/engine.ts';

test('renderer coalesces pending states, prioritizes export and resumes the latest hidden request', async () => {
  const original = globalThis.Worker;
  const workers: MockWorker[] = [];
  class MockWorker {
    messages: { id: number; state: typeof DEFAULT_STATE }[] = [];
    onmessage?: (event: { data: { id: number; svg: string; elapsed: number } }) => void;
    terminated = false;
    constructor() { workers.push(this); }
    postMessage(message: { id: number; state: typeof DEFAULT_STATE }) { this.messages.push(message); }
    terminate() { this.terminated = true; }
    finish() { this.onmessage?.({ data: { id: this.messages.at(-1)!.id, svg: this.messages.at(-1)!.state.seed, elapsed: 1 } }); }
  }
  globalThis.Worker = MockWorker as unknown as typeof Worker;
  try {
    const queue = new RenderQueue();
    const first = queue.request('main', DEFAULT_STATE);
    const discarded = queue.request('main', { ...DEFAULT_STATE, seed: 'discarded' });
    const latest = queue.request('main', { ...DEFAULT_STATE, seed: 'latest' });
    const download = queue.request('export', { ...DEFAULT_STATE, seed: 'export snapshot' }, 20);
    assert.equal(await first, null); assert.equal(await discarded, null);
    assert.equal(workers[0].messages.length, 1, 'Only one job is active');
    workers[0].finish();
    assert.equal(workers[0].messages.at(-1)!.state.seed, 'export snapshot');
    workers[0].finish();
    assert.equal((await download)!.svg, 'export snapshot');
    assert.equal(workers[0].messages.at(-1)!.state.seed, 'latest');
    queue.setPaused(true);
    assert.equal(workers[0].terminated, true);
    const hidden = queue.request('main', { ...DEFAULT_STATE, seed: 'hidden edit' });
    assert.equal(await latest, null);
    assert.equal(workers.length, 1);
    queue.setPaused(false);
    assert.equal(workers.length, 2);
    assert.equal(workers[1].messages[0].state.seed, 'hidden edit');
    workers[1].finish();
    assert.equal((await hidden)!.svg, 'hidden edit');
    queue.setPaused(true);
  } finally { globalThis.Worker = original; }
});

test('thumbnail cache is bounded by UTF-16 bytes and LRU entry count', () => {
  const cache = new PreviewCache(20, 2);
  cache.set('a', '1234'); cache.set('b', '1234');
  assert.equal(cache.get('a'), '1234');
  cache.set('c', '1234');
  assert.equal(cache.get('b'), undefined);
  cache.set('oversized', '12345678901');
  assert.equal(cache.get('oversized'), undefined);
  cache.set('a', '1234567');
  assert.equal(cache.get('c'), undefined);
  assert.equal(cache.get('a'), '1234567');
});
