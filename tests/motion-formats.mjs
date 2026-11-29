import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { unzipSync, strFromU8 } from 'fflate';
import { BufferSource, Input, MP4, WEBM, EncodedPacketSink } from 'mediabunny';
import { createSvg, normalizeState, exportRecipe } from '../src/engine.ts';
import { frameCount, sampleFrame } from '../src/animation.ts';

export async function checkMotionFormats(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 1024, height: 800 } });
  try {
    const page = await context.newPage();
    const snapshot = normalizeState({ family: 'ribbons', width: 192, height: 128, zoom: 80, frameX: 0.23,
      foreground: '#121212', background: '#f2b376', animation: { duration: 1, speed: 2, fps: 12, mode: 'repeat', easing: 'easeIn', tracks: { angle: 42, weight: 15 } } });
    await page.goto(origin + '/#p=' + encodeURIComponent(exportRecipe(snapshot)));
    await page.locator('#motion-panel summary').click();
    await page.locator('#motion-faster').click();
    assert.equal(await page.locator('#motion-speed').inputValue(), '3');
    await page.locator('#motion-slower').click();
    await page.locator('#motion-play').click();
    await page.waitForSelector('#artboard > .motion-canvas');
    await page.waitForTimeout(600);
    assert.equal(await page.locator('#motion-play').getAttribute('data-playing'), 'true');
    await page.locator('#motion-panel summary').click();
    await page.waitForFunction(() => document.querySelector('#motion-play').dataset.playing === 'false' && document.querySelector('#motion-seek').value === '0');
    assert.equal(await page.locator('.motion-canvas').count(), 0);
    assert.ok(await page.locator('#motion-panel').evaluate(el => !!(document.querySelector('.color-fields').compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)));
    await page.locator('#motion-panel summary').click();
    const range = page.locator('#delta-weight');
    await range.focus(); await range.press('Home');
    assert.ok(Number(await page.locator('#amp-weight').inputValue()) < 0);
    await page.locator('#amp-weight').fill('-0.75'); await page.locator('#amp-weight').press('Enter');
    assert.equal(await range.inputValue(), '-0.75');
    assert.equal(await page.locator('[data-endpoints=weight]').textContent(), snapshot.weight + ' → ' + (snapshot.weight - 0.75));
    await page.reload(); await page.locator('#motion-panel summary').click();
    assert.equal(await page.locator('#amp-weight').inputValue(), '-0.75');
    await page.locator('#amp-weight').fill('15'); await page.locator('#amp-weight').press('Enter');
    async function download(format) {
      await page.locator('#export-options').click();
      const pending = page.waitForEvent('download', { timeout: 30000 });
      await page.locator('[data-motion-format=' + format + ']').click();
      const file = await pending;
      assert.ok(file.suggestedFilename().endsWith('.' + format));
      return readFile(await file.path());
    }
    const bytes = await download('json'), json = JSON.parse(bytes);
    const zip = unzipSync(await download('lottie'));
    assert.equal(JSON.parse(strFromU8(zip['manifest.json'])).animations[0].loop, true);
    assert.deepEqual(JSON.parse(strFromU8(zip['animations/pattern.json'])), json);
    assert.equal(json.op, frameCount(snapshot.animation));
    assert.ok(json.assets.some(asset => asset.layers.some(layer => layer.ty === 4)));

    const player = await context.newPage();
    await player.setContent('<style>*{margin:0}#frame{width:192px;height:128px}</style><div id="frame"></div>');
    await player.addScriptTag({ path: createRequire(import.meta.url).resolve('lottie-web/build/player/lottie_light.min.js') });
    async function loadClip(data) {
      await player.evaluate(data => new Promise(resolve => {
        window.clip?.destroy();
        window.clip = window.lottie.loadAnimation({ container: document.querySelector('#frame'), renderer: 'svg', loop: false, autoplay: false, animationData: data });
        window.clip.addEventListener('DOMLoaded', resolve);
      }), data);
    }
    await loadClip(json);
    async function compare(frame, state = snapshot) {
      const difference = await player.evaluate(async ({ index, svg }) => {
        window.clip.goToAndStop(index, true);
        const image = async text => {
          const element = new Image(); element.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
          await element.decode();
          const canvas = document.createElement('canvas'); canvas.width = 192; canvas.height = 128;
          const ctx = canvas.getContext('2d'); ctx.drawImage(element, 0, 0, 192, 128);
          return ctx.getImageData(0, 0, 192, 128).data;
        };
        const copy = document.querySelector('#frame svg').cloneNode(true);
        copy.setAttribute('width', 192); copy.setAttribute('height', 128); copy.removeAttribute('style');
        const [actual, expected] = await Promise.all([image(new XMLSerializer().serializeToString(copy)), image(svg)]);
        return actual.reduce((total, value, i) => total + Math.abs(value - expected[i]), 0) / actual.length;
      }, { index: frame, svg: createSvg(sampleFrame(state, frame)) });
      assert.ok(difference < 5, state.family + ' Lottie mean channel error at frame ' + frame + ': ' + difference);
    }
    await compare(0); await compare(json.op - 1);
    await page.bringToFront();
    for (const format of ['mp4', 'webm']) {
      const data = await download(format);
      const input = new Input({ formats: [format === 'mp4' ? MP4 : WEBM], source: new BufferSource(data) });
      const track = await input.getPrimaryVideoTrack();
      assert.equal(await track.getDisplayWidth(), 192); assert.equal(await track.getDisplayHeight(), 128);
      assert.ok(Math.abs(await input.computeDuration() - 0.5) < 0.02);
      const packets = [];
      for await (const packet of new EncodedPacketSink(track).packets()) packets.push(packet);
      assert.equal(packets.length, json.op);
      assert.ok(packets[0].data.length > 100 && !Buffer.from(packets[0].data).equals(Buffer.from(packets.at(-1).data)));
      input.dispose();
      if (process.env.PTRNNS_TEST_MOVIES) {
        const { writeFile } = await import('node:fs/promises');
        await writeFile(process.env.PTRNNS_TEST_MOVIES + '.' + format, data);
      }
    }
    // Cover rigid rotation, clip masks, nested references, and reflected transparent tiles.
    for (const family of ['contours', 'truchet', 'noiseHalftone']) {
      const state = normalizeState({ ...snapshot, family, density: 6, transparent: true,
        animation: { ...snapshot.animation, mode: 'boomerang', tracks: { angle: 40 } } });
      await page.goto(origin + '/?test=' + family + '#p=' + encodeURIComponent(exportRecipe(state)));
      await loadClip(JSON.parse(await download('json')));
      await compare(0, state); await compare(3, state);
    }

    const rigid = normalizeState({ ...snapshot, animation: { ...snapshot.animation, fps: 60, mode: 'boomerang', tracks: { angle: 42 } } });
    await page.goto(origin + '/?test=rigid#p=' + encodeURIComponent(exportRecipe(rigid)));
    await page.locator('#motion-panel summary').click();
    await page.waitForSelector('#artboard g[id$="-cell"] > g > g[transform]', { state: 'attached' });
    await page.evaluate(() => {
      window.rotationGroup = document.querySelector('#artboard g[id$="-cell"] > g > g[transform]');
      window.rotationSamples = new Set();
      window.rotationObserver = new MutationObserver(() => window.rotationSamples.add(window.rotationGroup.getAttribute('transform')));
      window.rotationObserver.observe(window.rotationGroup, { attributes: true, attributeFilter: ['transform'] });
    });
    await page.locator('#motion-play').click();
    await page.waitForFunction(() => window.rotationSamples.size >= 5);
    await page.locator('#motion-play').click();
    assert.ok(await page.evaluate(() => { window.rotationObserver.disconnect(); return window.rotationGroup.isConnected; }));
    const svg = (await download('svg')).toString();
    assert.equal((svg.match(/<animateTransform /g) ?? []).length, 1);
    const movie = await context.newPage(), still = await context.newPage();
    await movie.setViewportSize({ width: 192, height: 128 });
    await still.setViewportSize({ width: 192, height: 128 });
    await movie.goto('data:image/svg+xml,' + encodeURIComponent(svg));
    await movie.evaluate(() => { document.documentElement.pauseAnimations(); document.documentElement.setCurrentTime(0.25); });
    await still.goto('data:image/svg+xml,' + encodeURIComponent(createSvg(sampleFrame(rigid, 15))));
    assert.ok((await movie.screenshot()).equals(await still.screenshot()), 'Rigid SVG reflects the boomerang apex in every visible tile');
    await movie.close(); await still.close();
    // Force the encoder fallbacks and a fractional sample rate.
    await page.addInitScript(() => Object.defineProperty(globalThis, 'VideoEncoder', { configurable: true, value: undefined }));
    const fractional = normalizeState({ ...snapshot, width: 193, animation: { ...snapshot.animation, duration: 1.1 } });
    await page.goto(origin + '/?test=software#p=' + encodeURIComponent(exportRecipe(fractional)));
    for (const format of ['mp4', 'webm']) {
      const data = await download(format);
      const input = new Input({ formats: [format === 'mp4' ? MP4 : WEBM], source: new BufferSource(data) });
      const track = await input.getPrimaryVideoTrack();
      assert.equal(await track.getDisplayWidth(), format === 'mp4' ? 194 : 193);
      assert.ok(Math.abs(await input.computeDuration() - 0.55) < 0.01);
      assert.equal(await track.getCodec(), format === 'mp4' ? 'avc' : 'vp8');
      input.dispose();
    }
  } finally { await context.close(); }
}
