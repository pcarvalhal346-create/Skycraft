import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGrid } from './helpers.js';
import { B } from '../src/blocks.js';
import { mulberry32 } from '../src/util.js';

// Compara a luz depois de edições incrementais com a luz recalculada de raiz para os mesmos blocos.
function check(bits) {
  const W = makeGrid(4242, bits, -1, -1, 3); const le = W.lightAll();
  const CH = 1 << bits, x0 = -CH, z0 = -CH, span = CH * 3;
  const rng = mulberry32(9);
  const top = (x, z) => { for (let y = 127; y > 0; y--) if (W.block(x, y, z)) return y; return 1; };
  const edits = [];
  for (let i = 0; i < 160; i++) {
    const x = x0 + 2 + Math.floor(rng() * (span - 4)), z = z0 + 2 + Math.floor(rng() * (span - 4));
    const r = rng(); const t = top(x, z);
    let y, id;
    if (r < 0.3) { y = t; id = B.air; } // partir à superfície
    else if (r < 0.5) { y = Math.max(2, t - 1 - Math.floor(rng() * 6)); id = B.air; } // escavar
    else if (r < 0.7) { y = Math.min(126, t + 1); id = B.torch; } // tocha
    else if (r < 0.85) { y = Math.min(126, t + 1 + Math.floor(rng() * 3)); id = B.stone; } // construir/teto
    else { y = Math.min(126, t + 1); id = B.lumen; } // bloco opaco emissor
    W.setRaw(x, y, z, id); le.update(x, y, z); edits.push([x, y, z, id]);
  }
  const inc = [...W.chunks.values()].map((c) => c.light.slice());
  W.lightAll();
  const merged = [...W.chunks.values()].map((c) => c.light.slice());
  W.lightReference();
  const ref = [...W.chunks.values()].map((c) => c.light);
  const cmp = (A) => { let d = 0; A.forEach((a, k) => { for (let i = 0; i < a.length; i++) if (a[i] !== ref[k][i]) d++; }); return d; };
  assert.equal(cmp(merged), 0, `fusão de bordas difere da referência global em ${cmp(merged)} células`);
  assert.equal(cmp(inc), 0, `luz incremental difere da referência global em ${cmp(inc)} células`);
}
test('luz incremental e fusão de bordas = referência global (chunks 16)', () => check(4));
test('luz incremental e fusão de bordas = referência global (chunks 32)', () => check(5));

test('tocha num túnel fechado ilumina e remove a luz ao ser partida', () => {
  const W = makeGrid(1, 4, -1, -1, 3); const le = W.lightAll();
  const x = 8, z = 8, y = 20; // profundo, dentro de pedra
  for (let d = -2; d <= 2; d++) { W.setRaw(x + d, y, z, B.air); le.update(x + d, y, z); }
  W.setRaw(x, y, z, B.torch); le.update(x, y, z);
  const L = (xx) => W.get(xx, z).light[((xx & 15) | ((z & 15) << 4) | (y << 8))] & 15;
  assert.equal(L(x), 14); assert.equal(L(x + 2), 12);
  W.setRaw(x, y, z, B.air); le.update(x, y, z);
  assert.equal(L(x + 2), 0); assert.equal(L(x), 0);
});
