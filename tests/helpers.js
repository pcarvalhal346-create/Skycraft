// Utilitários de teste: um "mundo" mínimo de chunks gerados pelo gerador real, sem three.js nem Workers.
import { configureChunks, CA, CV, CB, CM, WH, NSEC } from '../src/engine/config.js';
import { WorldGen } from '../src/worldgen.js';
import { computeLocalLight, LightEngine } from '../src/engine/lightcore.js';

export const LIT = 2;
export function makeGrid(seed, bits, cx0, cz0, n) {
  configureChunks(bits);
  const gen = new WorldGen(seed); const chunks = new Map();
  const key = (cx, cz) => cx + ',' + cz;
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    const c = { cx: cx0 + a, cz: cz0 + b, blocks: new Uint8Array(CV), light: new Uint8Array(CV), biomes: new Uint8Array(CA), markers: [], state: 1 };
    gen.generate(c); chunks.set(key(c.cx, c.cz), c);
  }
  const W = {
    chunks, gen,
    get(x, z) { return chunks.get(key(x >> CB, z >> CB)); },
    chunkAt(x, z) { const c = W.get(x, z); return c && c.state >= LIT ? c : null; },
    markLight() {},
    lightAll() { // luz completa: local em cada chunk + fusão das bordas, como o World faz
      for (const c of chunks.values()) { computeLocalLight(c.blocks, c.light); c.state = 1; }
      const le = new LightEngine(W);
      for (const c of chunks.values()) { c.state = LIT; le.mergeBorders(c); }
      return le;
    },
    // referência independente: luz local + BFS global semeada com TODAS as células acesas (sem mergeBorders)
    lightReference() {
      for (const c of chunks.values()) { computeLocalLight(c.blocks, c.light); c.state = LIT; }
      const le = new LightEngine(W);
      for (const sky of [true, false]) for (const c of chunks.values()) {
        let tail = 0; const Q = le.addQ;
        for (let i = 0; i < CV; i++) {
          const v = sky ? c.light[i] >> 4 : c.light[i] & 15; if (v <= 1) continue;
          Q[tail * 3] = c.cx * (1 << CB) + (i & CM); Q[tail * 3 + 1] = i >> (CB * 2); Q[tail * 3 + 2] = c.cz * (1 << CB) + ((i >> CB) & CM); tail++;
        }
        le.bfsAdd(tail, sky);
      }
      return le;
    },
    block(x, y, z) { const c = W.get(x, z); return c.blocks[(x & CM) | ((z & CM) << CB) | (y << (CB * 2))]; },
    setRaw(x, y, z, id) { const c = W.get(x, z); c.blocks[(x & CM) | ((z & CM) << CB) | (y << (CB * 2))] = id; },
  };
  return W;
}
export { WH, NSEC };
