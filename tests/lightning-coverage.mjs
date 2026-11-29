import assert from 'node:assert/strict';
import { createSvg, DEFAULT_STATE, selectFamily } from '../src/engine.ts';

export async function checkLightningCoverage(page) {
  const base = { ...selectFamily(DEFAULT_STATE, 'lightning'), transparent: true };
  const coverage = [];
  for (const seed of ['1480', 'pulse', 'storm']) {
    for (const [width, height] of [[400, 400], [225, 400], [400, 225]]) {
      const state = { ...base, seed, width, height };
      const svg = createSvg(state);
      assert.equal(createSvg(state), svg);
      const result = await page.evaluate(async ({ svg, width, height }) => {
        const image = new Image();
        image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        const data = ctx.getImageData(0, 0, width, height).data;
        const tiles = Array(16).fill(0);
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
          const tile = Math.floor(4 * y / height) * 4 + Math.floor(4 * x / width);
          tiles[tile] += data[(y * width + x) * 4 + 3] / 255;
        }
        return { total: tiles.reduce((sum, v) => sum + v) / (width * height), sparsest: Math.min(...tiles) * 16 / (width * height) };
      }, { svg, width, height });
      coverage.push(result.total);
      assert.ok(result.total >= 0.27 && result.total <= 0.65, JSON.stringify({ seed, width, height, ...result }));
      assert.ok(result.sparsest > 0.13, JSON.stringify({ seed, width, height, ...result }));
    }
  }
  console.log('Lightning ink coverage:', (Math.min(...coverage) * 100).toFixed(1) + '% –', (Math.max(...coverage) * 100).toFixed(1) + '%');
}
