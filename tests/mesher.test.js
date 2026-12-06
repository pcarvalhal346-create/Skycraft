import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGrid, NSEC } from './helpers.js';
import { configureChunks, CH } from '../src/engine/config.js';
import { meshSections, buildPad } from '../src/engine/mesher.js';
import { B } from '../src/blocks.js';

function quadsOf(geo) {
  const out = []; if (!geo) return out;
  for (let q = 0; q < geo.quads; q++) {
    const P = [], U = [];
    for (let k = 0; k < 4; k++) { const i = q * 4 + k; P.push([geo.pos[i * 3] / 16, geo.pos[i * 3 + 1] / 16, geo.pos[i * 3 + 2] / 16]); U.push([geo.uv[i * 2] / 16, geo.uv[i * 2 + 1] / 16]); }
    out.push({ P, U, tile: geo.tint[q * 16 + 3] });
  }
  return out;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const area = (P) => { const e1 = sub(P[1], P[0]), e2 = sub(P[3], P[0]); const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; return Math.hypot(...c); };

test('plano plano iluminado vira 1 quad (greedy) em vez de CH*CH', () => {
  configureChunks(4);
  const P = CH + 2, ny = 18; const blocks = new Uint8Array(P * P * ny), light = new Uint8Array(P * P * ny);
  for (let i = 0; i < P * P; i++) blocks[i] = B.stone; // camada y=0
  light.fill(0xf0, P * P); // ar com céu 15
  const out = meshSections({ blocks, light, y0: 0, ny, biomes: new Uint8Array(CH * CH).fill(2), sections: [0] });
  assert.equal(out[0].buckets[0].quads, 1);
  const naive = meshSections({ blocks, light, y0: 0, ny, biomes: new Uint8Array(CH * CH).fill(2), sections: [0], greedy: false });
  assert.equal(naive[0].buckets[0].quads, CH * CH);
});

for (const bits of [4, 5]) test(`terreno real: greedy cobre a mesma área com menos quads e UV repetem por bloco (chunk ${1 << bits})`, () => {
  const W = makeGrid(12345, bits, -1, -1, 3); W.lightAll();
  const c = W.chunks.get('0,0'); const sections = [...Array(NSEC).keys()];
  const pad = buildPad((a, b) => W.chunks.get((c.cx + a) + ',' + (c.cz + b)), sections);
  const g = meshSections({ ...pad, biomes: c.biomes, sections });
  const n = meshSections({ ...pad, biomes: c.biomes, sections, greedy: false });
  let qg = 0, qn = 0;
  for (let s = 0; s < NSEC; s++) for (let b = 0; b < 3; b++) {
    const A = quadsOf(g[s].buckets[b]), N = quadsOf(n[s].buckets[b]);
    qg += A.length; qn += N.length;
    const sa = A.reduce((t, q) => t + area(q.P), 0), sn = N.reduce((t, q) => t + area(q.P), 0);
    assert.ok(Math.abs(sa - sn) < 1e-6, `área diferente na secção ${s} bucket ${b}: ${sa} vs ${sn}`);
    // nos quads fundidos (área > 1) a extensão da UV é igual à extensão geométrica -> 1 tile por bloco
    for (const q of A) if (area(q.P) > 1.001) {
      const spans = [0, 1, 2].map((ax) => Math.max(...q.P.map((p) => p[ax])) - Math.min(...q.P.map((p) => p[ax]))).filter((v) => v > 1e-6).sort();
      if (spans.length !== 2) continue; // quads diagonais (plantas em cruz) não são fundidos
      const uvs = [0, 1].map((ax) => Math.max(...q.U.map((u) => u[ax])) - Math.min(...q.U.map((u) => u[ax]))).sort();
      assert.deepEqual(uvs.map((v) => +v.toFixed(4)), spans.map((v) => +v.toFixed(4)));
    }
  }
  assert.ok(qg < qn * 0.8, `greedy deveria reduzir os quads: ${qg} vs ${qn}`);
  console.log(`chunk ${1 << bits}: ${qn} quads sem fusão -> ${qg} com greedy (${Math.round((1 - qg / qn) * 100)}% menos)`);
});

test('só faces visíveis: bloco enterrado não gera geometria', () => {
  configureChunks(4);
  const P = CH + 2, ny = 18; const blocks = new Uint8Array(P * P * ny).fill(B.stone), light = new Uint8Array(P * P * ny);
  const out = meshSections({ blocks, light, y0: 0, ny, biomes: new Uint8Array(CH * CH), sections: [0] });
  // secção 0 toda sólida e rodeada de sólidos: só a face de cima (y=16 é sólido também) -> nada
  assert.equal(out[0].buckets[0], null);
});

test('água vai para o bucket transparente, folhas para cutout, pedra para opaco', () => {
  configureChunks(4);
  const P = CH + 2, ny = 18; const blocks = new Uint8Array(P * P * ny), light = new Uint8Array(P * P * ny).fill(0xf0);
  const at = (x, y, z) => (x + 1) + (z + 1) * P + y * P * P;
  blocks[at(2, 1, 2)] = B.stone; blocks[at(5, 1, 5)] = B.water; blocks[at(8, 1, 8)] = B.leaves_oak;
  const out = meshSections({ blocks, light, y0: 0, ny, biomes: new Uint8Array(CH * CH).fill(2), sections: [0] })[0].buckets;
  assert.equal(out[0].quads, 6); assert.equal(out[2].quads, 6); assert.equal(out[1].quads, 6);
});
