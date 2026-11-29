import { readFile, writeFile } from 'node:fs/promises';

const packages = ['d3-delaunay', 'delaunator', 'robust-predicates', 'medeo-font', 'fflate', 'svgpath', 'h264-mp4-encoder', 'mediabunny'];
const notices = await Promise.all(packages.map(async name => {
  const filename = name === 'medeo-font' ? 'LICENSE.txt' : name === 'h264-mp4-encoder' ? 'LICENSE.md' : 'LICENSE';
  const text = await readFile(new URL(`../node_modules/${name}/${filename}`, import.meta.url), 'utf8');
  return `${name}\n${'='.repeat(name.length)}\n${text}`;
}));
await writeFile(new URL('../dist/THIRD_PARTY_LICENSES.txt', import.meta.url), notices.join('\n\n'));
