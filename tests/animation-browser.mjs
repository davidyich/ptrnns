import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createSvg, DEFAULT_STATE, exportRecipe, normalizeState, selectFamily } from '../src/engine.ts';
import { sampleFrame, samplePosition } from '../src/animation.ts';

export async function checkAnimation(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 1040, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    const base = normalizeState({ ...DEFAULT_STATE, width: 320, height: 240, zoom: 75, frameX: 0.3,
      transparent: true, gradientEnabled: true, gradientTargets: ['weight', 'distortion'] });
    await page.goto(origin + '/#p=' + encodeURIComponent(exportRecipe(base)));
    assert.equal(await page.locator('#motion-transport').isVisible(), false);
    await page.locator('#motion-panel summary').click();
    assert.equal(await page.locator('#motion-panel summary').innerText(), 'ANIMATION');
    assert.equal(await page.locator('#motion-add-options [data-value=angle]').count(), 0);
    assert.equal(await page.locator('#motion-add-options [data-value=weight]').textContent(), 'Weight, %');
    await choose('motion-add', 'weight');
    async function choose(id, value) {
      await page.locator('#' + id).click();
      await page.locator('#' + id + '-options [data-value="' + value + '"]').click();
    }
    async function number(selector, value) {
      await page.locator(selector).fill(String(value));
      await page.locator(selector).press('Enter');
    }
    await number('#amp-weight', 14);
    await number('#amp-angle', 44);
    await number('#motion-duration', 2);
    await number('#motion-speed', 2);
    await choose('motion-waveform', 'triangle');
    await choose('motion-fps', '12');
    const current = () => page.evaluate(() => JSON.parse(localStorage.getItem('ptrnns:current:v1')));
    const snapshot = await current();
    assert.deepEqual(snapshot.animation, { tracks: { angle: 44, weight: 14 }, waveform: 'triangle', mode: 'loop', easing: 'linear', duration: 2, speed: 2, fps: 12 });
    await page.locator('#undo').click();
    assert.equal((await current()).animation.fps, 60);
    await page.locator('#redo').click();
    await page.reload();
    await page.locator('#motion-panel summary').click();
    assert.equal(await page.locator('#amp-weight').inputValue(), '14');
    await page.locator('#motion-seek').focus();
    await page.locator('#motion-seek').press('Home');
    for (let i = 0; i < 3; i++) await page.locator('#motion-seek').press('ArrowRight');
    assert.ok(Math.abs(Number(await page.locator('#motion-seek').inputValue()) - 0.25) < 1e-6);
    await page.waitForSelector('#artboard > .motion-canvas');
    await assertPreview(snapshot, 0.25);
    const originalSvg = await page.locator('#artboard > svg').elementHandle();
    // Many reversals in one turn should render the final, non-export-frame position.
    await page.locator('#motion-seek').evaluate(el => {
      for (const time of [0.96, 0.12, 0.8, 0.167]) {
        el.value = String(time); el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    await assertPreview(snapshot, 0.167);
    assert.ok(await originalSvg.evaluate(el => el.isConnected));
    assert.deepEqual(await current(), snapshot);
    await page.locator('#motion-play').click();
    const playhead = await page.evaluate(() => new Promise(resolve => {
      const seek = document.querySelector('#motion-seek'), samples = new Set();
      function next() { samples.add(seek.valueAsNumber); if (++ticks < 16) requestAnimationFrame(next); else resolve(samples.size); }
      let ticks = 0; requestAnimationFrame(next);
    }));
    assert.ok(playhead >= 12, 'The playhead advances at display cadence with a 12 fps export setting');
    await page.locator('#motion-play').click();
    assert.equal(await page.locator('#motion-play').getAttribute('data-playing'), 'false');
    assert.deepEqual(await current(), snapshot);

    // Cancel a real request before its worker finishes, then download a new snapshot.
    await page.locator('#motion-export').evaluate(el => { el.click(); el.click(); });
    await page.waitForFunction(() => document.querySelector('#motion-progress').hidden);
    const file = page.waitForEvent('download');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#export-options').click();
    await page.locator('#export-motion').click();
    await number('#amp-angle', 20);
    const download = await file;
    assert.ok(download.suggestedFilename().endsWith('.animated.svg'));
    const xml = await readFile(await download.path(), 'utf8');
    const stat = page.waitForEvent('download');
    await page.locator('#export-svg').click();
    const still = await readFile(await (await stat).path(), 'utf8');
    assert.ok(!still.includes('<animate'));
    assert.ok(still.includes('rotate(0)'));

    // Compare pixels of the standalone animated document with independent static
    // exports at the same instants, including the first frame of the next loop.
    const viewport = { width: base.width, height: base.height };
    const movie = await context.newPage(), reference = await context.newPage();
    await movie.setViewportSize(viewport);
    await reference.setViewportSize(viewport);
    const svgUrl = text => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
    await movie.goto(svgUrl(xml));
    const metadata = await movie.evaluate(() => {
      document.documentElement.pauseAnimations();
      return JSON.parse(document.querySelector('metadata').textContent);
    });
    assert.deepEqual(metadata.animation, snapshot.animation);
    assert.equal(await movie.locator('parsererror, image, script, [data-paper]').count(), 0);
    let first;
    for (const [seconds, index] of [[0.01, 0], [0.26, 3], [0.76, 9], [1.01, 0]]) {
      await movie.evaluate(time => document.documentElement.setCurrentTime(time), seconds);
      await reference.goto(svgUrl(createSvg(sampleFrame(snapshot, index))));
      const shot = await movie.screenshot();
      assert.ok(shot.equals(await reference.screenshot()), 'Exported pixels at ' + seconds + 's');
      if (!first) first = shot;
      if (index) assert.ok(!shot.equals(first), 'Motion changes the rendered image');
    }
    await page.bringToFront();
    await page.locator('[data-remove-track="angle"]').click();
    await page.locator('[data-remove-track="weight"]').click();
    assert.equal(await page.locator('#motion-transport').isVisible(), false);
    assert.equal(await page.locator('#motion-export').isDisabled(), true);
    await choose('motion-add', 'angle');
    assert.equal(await page.locator('#motion-export').isEnabled(), true);
    await page.setViewportSize({ width: 320, height: 740 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok((await page.locator('#motion-export').boundingBox()).height >= 44);
    await number('#amp-angle', 0);
    assert.equal(await page.locator('#motion-transport').isVisible(), false);
    await number('#amp-angle', -20);
    await page.locator('#motion-transport').waitFor();
    await page.locator('[data-view=library]').click();
    assert.equal(await page.locator('#motion-transport').isVisible(), false);
    await page.locator('#show-parameters').click();
    await page.locator('#motion-transport').waitFor();
    for (const [width, height] of [[320, 740], [844, 390], [768, 1024], [1440, 900], [2560, 1440]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => document.documentElement.classList.contains('compact-editor') === matchMedia('(max-width:680px), (max-width:960px) and (max-height:520px)').matches);
      const boxes = await page.evaluate(() => {
        const rect = s => document.querySelector(s).getBoundingClientRect();
        const compact = document.documentElement.classList.contains('compact-editor');
        const action = rect(compact ? '#more-toggle' : '#export-options');
        return { compact, stageBottom: rect('#stage').bottom, timeline: rect('#motion-transport').toJSON(),
          workspaceBottom: rect('#workspace').bottom, actionRight: action.right, fieldRight: rect('#format-toggle').right,
          brandLeft: rect('.brand').left, topGap: action.top, bottomGap: rect('main').top - action.bottom,
          pageWidth: document.documentElement.scrollWidth, seekHeight: rect('#motion-seek').height };
      });
      assert.ok(Math.abs(boxes.stageBottom - boxes.timeline.top) <= 1 && boxes.timeline.bottom <= boxes.workspaceBottom + 1);
      assert.ok(Math.abs(boxes.actionRight - boxes.fieldRight) <= 1 && boxes.pageWidth <= width, JSON.stringify(boxes));
      assert.equal(width - boxes.actionRight, 8);
      assert.equal(boxes.brandLeft, 8);
      assert.equal(boxes.topGap, boxes.compact ? 0 : 8);
      assert.equal(boxes.bottomGap, boxes.topGap);
      assert.ok(boxes.seekHeight >= (boxes.compact ? 44 : 36));
      assert.equal(await page.locator('#workspace .motion-transport button').count(), 1);
      assert.equal(await page.locator('.app-header #motion-play, .canvas-toolbar #motion-play, #parameters #motion-seek').count(), 0);
    }

    // Direct canvas motifs must agree with exported paths at fractional seek times.
    for (const [mode, shape] of [['halftone', 'circle'], ['halftone', 'ellipse'], ['halftone', 'cross'], ['dither', 'square'], ['blocks', 'diamond']]) {
      const raster = normalizeState({ ...selectFamily(base, 'noiseHalftone'), transparent: true, width: 320, height: 240,
        rasterMode: mode, rasterShape: shape, rasterField: 'wave', density: 14, gradientEnabled: true, gradientTargets: ['weight'],
        animation: { ...snapshot.animation, tracks: { weight: -35, angle: 15 } } });
      await page.goto(origin + '/?motif=' + shape + '#p=' + encodeURIComponent(exportRecipe(raster)));
      await page.locator('#motion-panel summary').click();
      await page.locator('#motion-seek').evaluate(el => {
        el.value = String(0.317 * Number(el.max)); el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await assertPreview(raster, 0.317);
    }

    async function assertPreview(state, phase) {
      const expected = createSvg(samplePosition(state, phase));
      await page.waitForFunction(async svg => {
        const motion = document.querySelector('#artboard > canvas');
        if (!motion) return false;
        const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        await img.decode();
        const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 120;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const pixels = source => {
          ctx.clearRect(0, 0, 160, 120); ctx.drawImage(source, 0, 0, 160, 120); return ctx.getImageData(0, 0, 160, 120).data;
        };
        const a = pixels(motion), b = pixels(img);
        let error = 0;
        for (let i = 3; i < a.length; i += 4) error += Math.abs(a[i] - b[i]);
        return error / (a.length / 4) < 4;
      }, expected, { timeout: 6000 });
    }
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}
