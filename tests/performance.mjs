import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { DEFAULT_STATE, FAMILIES, createSvg, exportRecipe, selectFamily, normalizeState } from '../src/engine.ts';

const results = new URL('../test-results/', import.meta.url);
await mkdir(results, { recursive: true });
const port = Number(process.env.PTRNNS_PORT || 4173);
const server = await preview({ preview: { host: '127.0.0.1', port, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.PTRNNS_CHROME, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    window.longTasks = [];
    new PerformanceObserver(list => window.longTasks.push(...list.getEntries().map(e => e.duration))).observe({ type: 'longtask', buffered: true });
  });
  const settled = async () => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
    await page.waitForFunction(() => document.querySelector('#artboard > svg') && document.querySelector('#artboard').getAttribute('aria-busy') === 'false');
  };
  let navigation = 0;
  const load = async state => {
    await page.goto(`http://127.0.0.1:${port}/?case=${++navigation}#p=` + encodeURIComponent(exportRecipe(state)));
    await settled();
  };
  const metrics = [];
  for (const id of ['radialMorph', 'squareRaster', 'noiseHalftone', 'noiseDither', 'noiseGlyphs']) {
    const state = normalizeState({ ...selectFamily(DEFAULT_STATE, id), density: 64, size: 40, chaos: 100, noiseDetail: 5 });
    const start = performance.now(), svg = createSvg(state), generationMs = performance.now() - start;
    await load(state);
    const result = await page.evaluate(() => {
      const board = document.querySelector('#artboard');
      return { previewNodes: board.querySelectorAll('*').length, sourcePaths: Number(board.dataset.sourcePaths), mode: board.dataset.renderMode, workerMs: Number(board.dataset.renderMs), mainThreadLongTasks: window.longTasks };
    });
    assert.equal(result.mode, 'bitmap', id + ': rasterization must run in the worker');
    assert.ok(result.previewNodes < 100, id + ': dense scene should not populate the DOM');
    const editMs = await page.evaluate(() => {
      window.longTasks = [];
      const start = performance.now(), input = document.querySelector('#weight');
      for (let i = 20; i <= 79; i++) { input.value = String(i); input.dispatchEvent(new Event('input', { bubbles: true })); }
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return performance.now() - start;
    });
    await settled();
    assert.equal(await page.locator('#artboard metadata').evaluate(el => JSON.parse(el.textContent).weight), 79);
    assert.ok(editMs < 500, id + ': edits must not synchronously generate dense SVG');
    metrics.push({ family: id, generationMs: Math.round(generationMs), sourceBytes: svg.length, sourceNodes: (svg.match(/<[A-Za-z]/g) || []).length, inputBurstMs: Math.round(editMs), ...result });
  }

  // Export freezes the requested recipe even if controls change before generation completes.
  await load(normalizeState({ ...selectFamily(DEFAULT_STATE, 'radialMorph'), density: 64, size: 40, zoom: 175, frameX: 0.09, gradientEnabled: true, gradientTargets: ['weight', 'distortion'] }));
  const download = page.waitForEvent('download');
  await page.locator('#export-svg').click();
  await page.locator('#weight-value').fill('61');
  await page.locator('#weight-value').press('Enter');
  const svgText = await readFile(await (await download).path(), 'utf8');
  assert.ok(!svgText.includes('<image'));
  const meta = await page.evaluate(svg => {
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    if (doc.querySelector('parsererror')) throw new Error('Invalid exported SVG');
    return JSON.parse(doc.querySelector('metadata').textContent);
  }, svgText);
  assert.equal(meta.weight, 94);
  await settled();
  assert.equal(await page.locator('#artboard metadata').evaluate(el => JSON.parse(el.textContent).weight), 61);

  // Dense SVG-as-image preview must preserve the exported crop and gradients.
  const freshDownload = page.waitForEvent('download');
  await page.locator('#export-svg').click();
  const freshSvg = await readFile(await (await freshDownload).path(), 'utf8');
  const pixels = await page.evaluate(async exported => {
    async function render(svg) {
      const image = new Image(); image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
      // Compare the same subpixel coverage for the vector and worker bitmap.
      const sample = document.createElement('canvas'); sample.width = sample.height = 1024;
      sample.getContext('2d').drawImage(image, 0, 0, 1024, 1024);
      const ctx = canvas.getContext('2d'); ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sample, 0, 0, 256, 256);
      return ctx.getImageData(0, 0, 256, 256).data;
    }
    const copy = document.querySelector('#artboard > svg').cloneNode(true), image = copy.querySelector('image');
    if (image) {
      const blob = await (await fetch(image.getAttribute('href'))).blob();
      const data = await new Promise(resolve => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.readAsDataURL(blob); });
      image.setAttribute('href', data);
    }
    const a = await render(new XMLSerializer().serializeToString(copy)), b = await render(exported);
    let sum = 0, changed = 0;
    for (let i = 0; i < a.length; i++) { const delta = Math.abs(a[i] - b[i]); sum += delta; if (delta > 24) changed++; }
    return { meanChannelError: sum / a.length, changedFraction: changed / a.length };
  }, freshSvg);
  assert.ok(pixels.meanChannelError < 2 && pixels.changedFraction < 0.02, JSON.stringify(pixels));
  const sourceBefore = await page.locator('#artboard image').getAttribute('href');
  await page.locator('#zoom-in').click();
  await settled();
  assert.equal(await page.locator('#artboard image').getAttribute('href'), sourceBefore, 'Framing reuses geometry');

  // Lazy library and no idle redraws, including hidden/resumed worker requests.
  await load(selectFamily(DEFAULT_STATE, 'noiseHalftone'));
  const initialThumbs = await page.locator('#pattern-library img[src]').count();
  assert.ok(initialThumbs < FAMILIES.length);
  await page.locator('.noise-controls summary').click();
  await page.locator('#noise-blend').click();
  await page.locator('#noise-blend-options [data-value=difference]').click();
  await page.locator('#noiseMix-value').fill('83');
  await page.locator('#noiseMix-value').press('Enter');
  await settled();
  await page.reload(); await settled();
  assert.equal(await page.locator('#artboard metadata').evaluate(el => JSON.parse(el.textContent).noiseMix), 83);
  await page.locator('.noise-controls summary').click();
  assert.equal(await page.locator('#noise-blend-options [aria-pressed="true"]').getAttribute('data-value'), 'difference');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    const input = document.querySelector('#weight'); input.value = '45'; input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(120);
  assert.equal(await page.locator('#artboard metadata').evaluate(el => JSON.parse(el.textContent).weight), 94);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await settled();
  assert.equal(await page.locator('#artboard metadata').evaluate(el => JSON.parse(el.textContent).weight), 45);
  await page.evaluate(() => {
    window.artMutations = 0;
    window.artObserver = new MutationObserver(() => window.artMutations++);
    window.artObserver.observe(document.querySelector('#artboard'), { subtree: true, childList: true, attributes: true });
  });
  await page.waitForTimeout(350);
  assert.equal(await page.evaluate(() => window.artMutations), 0, 'Unchanged artwork stays idle');

  const contact = await browser.newPage({ viewport: { width: 1500, height: 960 } });
  await contact.setContent(`<html><body style="margin:0;padding:24px;background:#171717;color:#eee;font:16px monospace;display:grid;grid-template-columns:repeat(5,1fr);gap:20px">${FAMILIES.filter(f => f.noise).map(f => `<section><div style="height:300px">${createSvg(selectFamily(DEFAULT_STATE, f.id), `contact-${f.id}`).replace('<svg ', '<svg style="width:100%;height:100%" ')}</div><p>${f.name}</p></section>`).join('')}</body></html>`);
  await contact.screenshot({ path: new URL('new-patterns.png', results).pathname, fullPage: true });
  assert.deepEqual(errors, []);
  await writeFile(new URL('performance-report.json', results), JSON.stringify({ browser: await browser.version(), viewport: '1440×1000 @ 1×', metrics, pixels, initialThumbs, checks: ['latest-state wins', 'snapshot export', 'dense preview/export pixels', 'frame reuse', 'lazy thumbnails', 'noise persistence', 'hidden/resumed queue', 'idle canvas'] }, null, 2));
  console.log(JSON.stringify({ metrics, pixels, initialThumbs }, null, 2));
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
