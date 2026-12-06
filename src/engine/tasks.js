// Tarefas pesadas partilhadas entre o Web Worker e o modo síncrono de reserva (sem Workers).
import { CA, CV } from './config.js';
import { computeLocalLight } from './lightcore.js';
import { meshSections } from './mesher.js';

// Geração completa de um chunk: relevo, cavernas, estruturas, edições do jogador e luz local.
export function runGen(gen, { cx, cz, diffs }) {
  const c = { cx, cz, blocks: new Uint8Array(CV), light: new Uint8Array(CV), biomes: new Uint8Array(CA), markers: [], heights: null };
  gen.generate(c);
  if (diffs) for (let i = 0; i < diffs.length; i += 2) c.blocks[diffs[i]] = diffs[i + 1];
  computeLocalLight(c.blocks, c.light);
  return { cx, cz, blocks: c.blocks, light: c.light, biomes: c.biomes, heights: c.heights, markers: c.markers };
}
export const genTransfer = (r) => [r.blocks.buffer, r.light.buffer, r.biomes.buffer, r.heights.buffer];

export function runMesh(job) { return meshSections(job); }
export function meshTransfer(out) {
  const t = [];
  for (const s of out) for (const g of s.buckets) if (g) t.push(g.pos.buffer, g.uv.buffer, g.light.buffer, g.tint.buffer, g.index.buffer);
  return t;
}
