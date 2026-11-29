import assert from 'node:assert/strict';
import { checkLightningCoverage } from './lightning-coverage.mjs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { chromium } from 'playwright';
import { DEFAULT_STATE, FAMILIES, FAMILY_MIGRATIONS, createSvg, selectFamily } from '../src/engine.ts';

const source = stripTypeScriptTypes(await readFile(new URL('../src/vector-tree.ts', import.meta.url), 'utf8')) +
  stripTypeScriptTypes((await readFile(new URL('../src/raster-preview.ts', import.meta.url), 'utf8')).replace(/^import .*?;$/m, ''));
const browser = await chromium.launch({ executablePath: process.env.PTRNNS_CHROME, headless: true });
try {
  const page = await browser.newPage();
  await checkLightningCoverage(page);
  await page.evaluate(async source => {
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    window.rasterPreview = (await import(url)).rasterPreview;
    URL.revokeObjectURL(url);
  }, source);
  const comparisons = [];
  const scenarios = [
    ...FAMILIES.map(family => ({ family, dense: false })),
    ...Object.keys(FAMILY_MIGRATIONS).map(id => ({ family: { id }, dense: false })),
    ...['circle', 'square', 'cross', 'diamond', 'ellipse'].flatMap(rasterShape => ['noise', 'wave'].map(rasterField => ({ family: { id: 'noiseHalftone' }, dense: false, changes: { rasterShape, rasterField, rasterMode: 'dither' } }))),
    ...FAMILIES.filter(family => ['scales', 'truchet'].includes(family.id)).map(family => ({ family, dense: true })),
  ];
  for (const { family, dense, changes = {} } of scenarios) {
    for (const gradient of [false, true]) {
      const state = { ...selectFamily(DEFAULT_STATE, family.id), ...changes, ...(dense ? { density: 64, size: 40, rhythm: 24 } : {}), width: 1000, height: 700, transparent: true, angle: 37, gradientEnabled: gradient, gradientTargets: ['weight', 'distortion'], gradientStrength: -70, gradientMultiplier: 1.6 };
      const svg = createSvg(state);
      const result = await page.evaluate(async ({ svg, width, height }) => {
        const raster = await window.rasterPreview(svg, width, height, 320);
        async function pixels(blob) {
          const image = new Image(), url = URL.createObjectURL(blob); image.src = url; await image.decode();
          const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 224;
          const ctx = canvas.getContext('2d'); ctx.fillStyle = '#222'; ctx.fillRect(0, 0, 320, 224); ctx.drawImage(image, 0, 0, 320, 224);
          URL.revokeObjectURL(url); return ctx.getImageData(0, 0, 320, 224).data;
        }
        const a = await pixels(raster), b = await pixels(new Blob([svg], { type: 'image/svg+xml' }));
        let sum = 0, significant = 0;
        for (let i = 0; i < a.length; i++) { const delta = Math.abs(a[i] - b[i]); sum += delta; if (delta > 24) significant++; }
        return { meanError: sum / a.length, significantFraction: significant / a.length };
      }, { svg, width: state.width, height: state.height });
      comparisons.push({ family: family.id, dense, changes, gradient, ...result });
      assert.ok(result.meanError < 2 && result.significantFraction < 0.025, `${family.id}, gradient ${gradient}: ${JSON.stringify(result)}`);
    }
  }
  await mkdir(new URL('../test-results/', import.meta.url), { recursive: true });
  await writeFile(new URL('../test-results/raster-report.json', import.meta.url), JSON.stringify(comparisons, null, 2));
  const names = { circle: 'Круг', square: 'Квадрат', cross: 'Крест', diamond: 'Ромб', ellipse: 'Эллипс' };
  const base = selectFamily(DEFAULT_STATE, 'noiseHalftone');
  await page.setViewportSize({ width: 1400, height: 760 });
  await page.setContent(`<html lang="ru"><body style="margin:0;padding:24px;background:#181818;color:#eee;font:15px monospace;display:grid;grid-template-columns:repeat(5,1fr);gap:20px">${['noise', 'wave'].flatMap(rasterField => Object.entries(names).map(([rasterShape, name]) => `<section><div style="height:280px">${createSvg({ ...base, rasterField, rasterShape }, `${rasterField}-${rasterShape}`).replace('<svg ', '<svg style="width:100%;height:100%" ')}</div><p>${name} · ${rasterField === 'noise' ? 'шум' : 'поток'}</p></section>`)).join('')}</body></html>`);
  await page.screenshot({ path: new URL('../test-results/raster-options.png', import.meta.url).pathname, fullPage: true });
  console.log(`PASS: ${comparisons.length} raster/vector comparisons; worst mean channel error ${Math.max(...comparisons.map(x => x.meanError)).toFixed(3)} / 255`);
} finally { await browser.close(); }
