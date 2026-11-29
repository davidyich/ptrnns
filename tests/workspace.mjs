import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { verifyInspectorTouch } from './inspector-touch.mjs';
import { DEFAULT_STATE, selectFamily, exportRecipe } from '../src/engine.ts';

const port = Number(process.env.PTRNNS_PORT || 4194);
const server = process.env.PTRNNS_URL ? null : await preview({ preview: { host: '127.0.0.1', port, strictPort: true } });
const url = process.env.PTRNNS_URL || `http://127.0.0.1:${port}/`;
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.PTRNNS_CHROME, args: ['--no-proxy-server', '--disable-quic'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const family of ['ribbons', 'squareRaster']) {
    const base = selectFamily(DEFAULT_STATE, family);
    const state = { ...base, width: 810, height: 630, density: family === 'ribbons' ? 9 : 62, size: 55,
      zoom: 25, frameX: 2.2, frameY: -1.7, transparent: true };
    await page.goto(url + '#p=' + encodeURIComponent(exportRecipe(state)), { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(id => {
      const board = document.querySelector('#artboard');
      return board?.querySelector('metadata') && board.getAttribute('aria-busy') !== 'true' &&
        JSON.parse(board.querySelector('metadata').textContent).family === id;
    }, state.family);
    const downloading = page.waitForEvent('download');
    await page.keyboard.press('e');
    const svg = await readFile(await (await downloading).path(), 'utf8');
    assert.ok(!svg.includes('<image'), 'Export must remain vector');
    const pixels = await page.evaluate(async exported => {
      async function alpha(svg) {
        const img = new Image();
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        await img.decode();
        const canvas = document.createElement('canvas'); canvas.width = 360; canvas.height = 280;
        // Supersample both vector and bitmap sources. At 25% zoom each output
        // pixel can contain several motifs; browser SVG antialiasing depends on resolution.
        const sample = document.createElement('canvas'); sample.width = 1440; sample.height = 1120;
        sample.getContext('2d').drawImage(img, 0, 0, sample.width, sample.height);
        const ctx = canvas.getContext('2d'); ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(sample, 0, 0, 360, 280);
        return ctx.getImageData(0, 0, 360, 280).data;
      }
      const copy = document.querySelector('#artboard > svg').cloneNode(true);
      const image = copy.querySelector('image');
      if (image) {
        const blob = await (await fetch(image.getAttribute('href'))).blob();
        const data = await new Promise(resolve => {
          const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.readAsDataURL(blob);
        });
        image.setAttribute('href', data);
      }
      const a = await alpha(new XMLSerializer().serializeToString(copy)), b = await alpha(exported);
      const ink = Array(16).fill(0);
      let delta = 0;
      for (let y = 0; y < 280; y++) for (let x = 0; x < 360; x++) {
        const i = (y * 360 + x) * 4 + 3;
        ink[Math.floor(y / 70) * 4 + Math.floor(x / 90)] += b[i] / 255;
        delta += Math.abs(a[i] - b[i]);
      }
      return { minInk: Math.min(...ink), meanAlphaError: delta / (360 * 280) };
    }, svg);
    assert.ok(pixels.minInk > 200, 'Missing artwork in an outer cell: ' + JSON.stringify(pixels));
    assert.ok(pixels.meanAlphaError < 10, 'Preview/export mismatch: ' + JSON.stringify(pixels));
    const nav = await page.evaluate(async () => {
      const board = document.querySelector('#artboard'), svg = board.firstElementChild;
      const source = svg.querySelector('image, [id$="-cell"]'), count = svg.querySelectorAll('*').length;
      const viewport = document.querySelector('#canvas-viewport');
      const box = board.getBoundingClientRect(), frames = [];
      for (let batch = 0; batch < 12; batch++) {
        const start = performance.now();
        for (let i = 0; i < 6; i++) viewport.dispatchEvent(new WheelEvent('wheel', {
          ctrlKey: true, deltaY: batch % 2 ? 28 : -28, clientX: box.x + 90, clientY: box.y + 100, cancelable: true,
        }));
        await new Promise(resolve => requestAnimationFrame(resolve));
        frames.push(performance.now() - start);
      }
      return { retained: board.firstElementChild === svg && svg.contains(source), nodes: count,
        growth: svg.querySelectorAll('*').length - count, medianFrameMs: frames.sort((a,b) => a-b)[6] };
    });
    assert.ok(nav.retained && nav.growth === 0);
    console.log(family, { ...pixels, ...nav });
  }

  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  const savedArtwork = await page.locator('#artboard metadata').textContent();
  const accent = () => page.locator('html').evaluate(el => getComputedStyle(el).getPropertyValue('--accent'));
  const beforeAccent = await accent();
  await page.locator('.brand').click();
  assert.notEqual(await accent(), beforeAccent);
  assert.equal(await page.locator('#artboard metadata').textContent(), savedArtwork);
  const mark = await page.locator('.brand-mark').boundingBox(), word = await page.locator('.brand-word').boundingBox();
  assert.equal(mark.height, word.height);
  assert.ok(await page.locator('.brand').evaluate(el => {
    const chip = document.createElement('i');
    chip.style.color = 'var(--accent)';
    el.append(chip);
    const accent = getComputedStyle(chip).color;
    chip.remove();
    return [...el.querySelectorAll('path')].every(path => getComputedStyle(path).fill === accent);
  }));
  assert.equal(await page.locator('.language-dock button').first().getAttribute('lang'), 'en');
  const repo = await page.locator('.repo-link').boundingBox(), library = await page.locator('.language-dock').boundingBox();
  assert.ok(Math.abs(repo.x + repo.width - library.x - library.width) < 2);
  assert.equal(await page.locator('.language-dock .repo-link').getAttribute('href'), 'https://github.com/davidyich/ptrnns');
  await page.locator('#foreground').click();
  const red = page.locator('[data-rgb="0"]');
  const previousRed = Number(await red.inputValue());
  await red.press(previousRed ? 'ArrowLeft' : 'ArrowRight');
  assert.notEqual(Number(await red.inputValue()), previousRed);
  await red.press('Escape');
  assert.equal(await page.locator('#color-picker').isVisible(), false);
  await page.locator('#gradient-toggle').click();
  assert.equal(await page.locator('#gradient-enabled, [data-gradient-target=opacity]').count(), 0);
  assert.equal(await page.locator('#gradient-toggle').getAttribute('aria-expanded'), 'true');
  await page.locator('#gradient-toggle').click();
  assert.equal(await page.locator('#gradient-toggle').getAttribute('aria-expanded'), 'false');
  await page.locator('[data-language=ru]').click();
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('lang'), 'ru');
  await page.locator('[data-language=en]').click();
  assert.equal(await page.locator('#save span').textContent(), 'SAVE');
  const dock = await page.locator('.render-status').boundingBox();
  const language = await page.locator('.language-dock').boundingBox();
  assert.ok(Math.abs(dock.y + dock.height - language.y - language.height) < 2);
  assert.ok(language.y + language.height > 880);
  await page.locator('#pattern-search').fill('Radial raster');
  assert.equal(await page.locator('#library-count').textContent(), '01');
  await page.locator('#canvas-viewport').focus();
  await page.keyboard.press('s');
  assert.equal(await page.locator('#saved-count').textContent(), '01');
  let previousStageHeight;
  for (const [width, height] of [[3440, 1440], [3440, 2160], [768, 1024]]) {
    await page.setViewportSize({ width, height });
    const bounds = await page.evaluate(() => {
      const rect = s => document.querySelector(s).getBoundingClientRect();
      return { width: innerWidth, height: innerHeight, documentHeight: document.documentElement.scrollHeight,
        left: rect('.library-panel').left, right: rect('.controls-panel').right,
        top: ['.search-box', '.canvas-toolbar', '.controls-panel .panel-heading'].map(s => rect(s).top),
        bottom: ['.language-dock', '.canvas-details', '.render-status'].map(s => rect(s).bottom),
        stageHeight: rect('#stage').height };
    });
    assert.ok(bounds.left < 40 && width - bounds.right < 45, JSON.stringify(bounds));
    assert.ok(Math.max(...bounds.top) - Math.min(...bounds.top) < 2, JSON.stringify(bounds));
    assert.ok(bounds.bottom.every(y => height - y >= 0 && height - y < 14), JSON.stringify(bounds));
    assert.ok(bounds.documentHeight <= height + 1);
    if (height === 2160) assert.ok(bounds.stageHeight - previousStageHeight >= 715);
    previousStageHeight = bounds.stageHeight;
    await page.locator('#gradient-toggle').click();
    const after = await page.locator('#stage').boundingBox();
    assert.equal(after.height, bounds.stageHeight);
  }
  // Portrait frames stay inside their viewport, independently of inspector scrolling.
  for (const [width, height] of [[320, 568], [390, 844], [680, 350], [681, 390], [768, 1024], [1024, 600], [1440, 900], [3440, 1440]]) {
    await page.setViewportSize({ width, height });
    for (const ratio of ['9:16', '3:4', '2:3', '4:5']) {
      await page.locator('#format-toggle').click();
      await page.locator(`[data-format="${ratio}"]`).click();
      const boxes = await page.evaluate(() => {
        const rect = s => document.querySelector(s).getBoundingClientRect().toJSON();
        return { art: rect('#artboard'), viewport: rect('#canvas-viewport'), stage: rect('#stage'),
          width: rect('#width'), height: rect('#height'), preset: rect('#format-toggle'), fit: rect('#zoom-fit'), undo: rect('#undo') };
      });
      const { art, viewport, stage } = boxes, [w, h] = ratio.split(':').map(Number);
      assert.ok(art.width > 0 && Math.abs(art.width / art.height - w / h) < 0.006);
      for (const bounds of [viewport, stage]) {
        assert.ok(art.left >= bounds.left - 1 && art.top >= bounds.top - 1 && art.right <= bounds.right + 1 && art.bottom <= bounds.bottom + 1, JSON.stringify({ width, height, ratio, boxes }));
      }
      if (width <= 680) {
        await page.evaluate(() => window.scrollTo(0, 0));
        const onScreen = await page.locator('#artboard').boundingBox();
        assert.ok(onScreen.y >= 0 && onScreen.y + onScreen.height <= height + 1, JSON.stringify(onScreen));
      }
      assert.equal(boxes.width.top, boxes.height.top);
      assert.equal(boxes.width.top, boxes.preset.top);
      assert.equal(boxes.undo.top, boxes.fit.top);
      assert.ok(boxes.fit.right <= width && boxes.preset.right <= width);
    }
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  const initialWidth = Number(await page.locator('#width').inputValue());
  const number = await page.locator('#width').boundingBox();
  await page.mouse.move(number.x + 8, number.y + 12);
  await page.mouse.down();
  await page.mouse.move(number.x + 45, number.y + 12, { steps: 4 });
  await page.mouse.up();
  assert.equal(Number(await page.locator('#width').inputValue()), initialWidth + 37);
  await page.locator('#undo').click();
  assert.equal(Number(await page.locator('#width').inputValue()), initialWidth);
  const viewport = page.locator('#canvas-viewport');
  await viewport.focus();
  for (const [id, hint] of [['undo', 'Z'], ['redo', 'Z'], ['zoom-in', '+'], ['zoom-out', '−'], ['zoom-fit', 'F'], ['toggle-rulers', 'L']]) {
    assert.equal(await page.locator('#' + id + ' kbd').count(), 0);
    await page.locator('#' + id).hover();
    assert.ok((await page.locator('#icon-tooltip').textContent()).endsWith(hint));
  }
  await viewport.press('f');
  assert.equal(await page.locator('#zoom-value').textContent(), '100%');
  await viewport.press('=');
  assert.equal(await page.locator('#zoom-value').textContent(), '125%');
  await viewport.press('-');
  assert.equal(await page.locator('#zoom-value').textContent(), '100%');
  const rulers = await page.locator('#toggle-rulers').getAttribute('aria-pressed');
  await viewport.press('l');
  assert.notEqual(await page.locator('#toggle-rulers').getAttribute('aria-pressed'), rulers);

  await page.locator('#background').click();
  const plane = page.locator('#color-plane');
  const previous = await page.locator('#background-hex').inputValue();
  await plane.click({ position: { x: 60, y: 65 } });
  const picked = await page.locator('#background-hex').inputValue();
  assert.notEqual(picked, previous);
  await plane.press('Shift+ArrowRight');
  assert.notEqual(await page.locator('#background-hex').inputValue(), picked);
  await plane.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'background');
  await page.locator('#foreground-hex').fill('#FFFFFF');
  await page.locator('#foreground-hex').press('Tab');
  assert.ok(await page.locator('#artboard').evaluate(el => el.matches('.transparent.dark-matte')));
  await page.locator('#foreground-hex').fill('#111111');
  await page.locator('#foreground-hex').press('Tab');
  assert.ok(await page.locator('#artboard').evaluate(el => el.matches('.transparent:not(.dark-matte)')));
  await page.locator('#palette-toggle').click();
  assert.equal(await page.locator('#palettes button').count(), 24);
  await page.locator('[data-palette="23"]').click();
  assert.equal(await page.locator('#palettes').isVisible(), false);
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  phone.on('pageerror', error => errors.push(error.message));
  await phone.goto(url);
  await verifyInspectorTouch(phone);
  const box = selector => phone.locator(selector).boundingBox();
  for (const [width, height] of [[320, 568], [390, 844], [844, 390]]) {
    await phone.setViewportSize({ width, height });
    await phone.locator('#show-parameters').tap();
    await phone.locator('#width').scrollIntoViewIfNeeded();
    assert.equal(await phone.locator('.xy-pad').count(), 0);
    assert.ok(await phone.locator('#angle-value').isVisible());
    const stage = await box('#stage'), footer = await box('.top-actions');
    const inspector = await box('#parameters');
    assert.ok(stage.height >= 90 && inspector.height >= 90 && stage.y + stage.height <= inspector.y);
    assert.ok(Math.abs(footer.y + footer.height - height) <= 1);
    await phone.locator('#new-seed').tap();
    await phone.waitForFunction(() => JSON.parse(document.querySelector('#artboard metadata').textContent).seed === document.querySelector('#seed').value);
    assert.deepEqual(await box('#stage'), stage);
    assert.deepEqual(await box('.top-actions'), footer);
    assert.ok(await phone.locator('#parameters').evaluate(el => el.scrollTop > 0));
    const rootScroll = await phone.evaluate(() => ({ height: innerHeight, scrollHeight: document.documentElement.scrollHeight, y: scrollY }));
    assert.ok(rootScroll.scrollHeight <= rootScroll.height && rootScroll.y === 0, JSON.stringify({ width, ...rootScroll }));
    assert.equal(await phone.locator('.repo-link').isVisible(), false);
    await phone.locator('#more-toggle').tap();
    assert.equal(await phone.locator('.repo-link').getAttribute('href'), 'https://github.com/davidyich/ptrnns');
    assert.equal(await phone.locator('.repo-link').isVisible(), true);
    await phone.keyboard.press('Escape');
    assert.equal(await phone.evaluate(() => document.activeElement.id), 'more-toggle');
  }
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.locator('#more-toggle').tap();
  await phone.locator('[data-language=ru]').tap();
  assert.equal(await phone.locator('#save span').textContent(), 'СОХРАНИТЬ');
  assert.equal(await phone.locator('#more-menu').isVisible(), false);
  await phone.locator('[data-view=library]').tap();
  await phone.locator('[data-family=radialMorph]').tap();
  await phone.locator('#focusX-value').fill('47');
  await phone.locator('#focusX-value').press('Enter');
  assert.equal(await phone.locator('#focusY-value').inputValue(), '0');
  await phone.setViewportSize({ width: 1024, height: 844 });
  await phone.locator('#xy-pad').waitFor();
  assert.equal(await phone.locator('#focusX').inputValue(), '47');
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.locator('#focusX-value').waitFor();
  assert.equal(await phone.locator('#focusX-value').inputValue(), '47');
  await phone.locator('[data-view=library]').tap();
  await phone.locator('[data-family=lightning]').tap();
  assert.equal(await phone.locator('#show-parameters').getAttribute('aria-pressed'), 'true');
  await phone.locator('#format-toggle').tap();
  await phone.locator('[data-format="9:16"]').tap();
  await phone.locator('#background').tap();
  assert.equal(await phone.locator('#color-plane').isVisible(), false);
  assert.equal(await phone.evaluate(() => document.activeElement.id), 'picker-s');
  const originalColor = await phone.locator('#background-hex').inputValue();
  await phone.locator('[data-hsv-entry=v]').fill('42');
  await phone.locator('[data-hsv-entry=v]').press('Enter');
  assert.equal(await phone.locator('#picker-v').inputValue(), '42');
  assert.notEqual(await phone.locator('#background-hex').inputValue(), originalColor);
  await phone.keyboard.press('Escape');
  await phone.locator('#undo').tap();
  assert.equal(await phone.locator('#background-hex').inputValue(), originalColor);
  await phone.locator('#background').tap();
  await phone.locator('#transparent').check();
  await phone.keyboard.press('Escape');
  await phone.locator('#save').tap();
  await phone.locator('[data-view=saved]').tap();
  await phone.locator('[data-load]').first().tap();
  await phone.waitForFunction(() => document.querySelector('#artboard').getAttribute('aria-busy') === 'false');
  const art = await box('#artboard'), phoneViewport = await box('#canvas-viewport');
  assert.ok(art.y >= phoneViewport.y - 1 && art.y + art.height <= phoneViewport.y + phoneViewport.height + 1);
  const downloadEvent = phone.waitForEvent('download');
  await phone.locator('#export-svg').tap();
  const download = await downloadEvent;
  const exported = await readFile(await download.path(), 'utf8');
  const metadata = await phone.evaluate(xml => JSON.parse(new DOMParser().parseFromString(xml, 'image/svg+xml').querySelector('metadata').textContent), exported);
  assert.deepEqual([metadata.family, metadata.transparent, metadata.width, metadata.height], ['lightning', true, 675, 1200]);
  await phone.close();
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  if (server) await new Promise(resolve => server.httpServer.close(resolve));
}
