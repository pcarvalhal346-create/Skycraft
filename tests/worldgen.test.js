import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { configureChunks, CA, CV } from '../src/engine/config.js';
import { WorldGen } from '../src/worldgen.js';

const genChunk = (g, bits, cx, cz) => { configureChunks(bits); const c = { cx, cz, blocks: new Uint8Array(CV), biomes: new Uint8Array(CA), markers: [] }; g.generate(c); return c; };

test('gerador é determinístico para o mesmo seed', () => {
  const a = genChunk(new WorldGen(777), 4, 3, -2), b = genChunk(new WorldGen(777), 4, 3, -2);
  assert.equal(createHash('md5').update(a.blocks).digest('hex'), createHash('md5').update(b.blocks).digest('hex'));
});

test('chunks de 32 produzem exatamente os mesmos blocos que 4 chunks de 16 (vila, túmulo e terreno)', () => {
  const g = new WorldGen(12345); let bad = 0;
  for (const [X, Z] of [[0, 0], [-4, -1], [2, 3]]) {
    const big = genChunk(g, 5, X, Z);
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const sm = genChunk(g, 4, X * 2 + a, Z * 2 + b);
      for (let y = 0; y < 128; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) if (sm.blocks[x | (z << 4) | (y << 8)] !== big.blocks[(x + a * 16) | ((z + b * 16) << 5) | (y << 10)]) bad++;
      // marcadores (baús, inimigos, NPCs) também coincidem
      const inside = big.markers.filter((m) => Math.floor(m.x / 16) === X * 2 + a && Math.floor(m.z / 16) === Z * 2 + b);
      assert.deepEqual(new Set(inside.map((m) => JSON.stringify(m))), new Set(sm.markers.map((m) => JSON.stringify(m))));
    }
  }
  assert.equal(bad, 0);
});
