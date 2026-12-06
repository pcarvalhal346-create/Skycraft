// Iluminação voxel (luz do céu no nibble alto, luz de blocos no nibble baixo).
//  - computeLocalLight: luz de um chunk isolado (corre no Web Worker logo após a geração).
//  - LightEngine: junção das bordas entre chunks e atualização INCREMENTAL ao colocar/partir blocos
//    (remoção + repropagação por BFS), em vez de recalcular 3x3 chunks inteiros.
// Regra de propagação única (usada em todos os passos para manter o estado consistente):
//   nível do vizinho = L - 1 - atenuação(bloco do vizinho); exceção: luz do céu 15 desce sem perda por blocos
//   sem atenuação. Blocos opacos não recebem luz.
import { IS_OPAQUE, LIGHT_EMIT, LIGHT_ATTEN } from '../blocks.js';
import { CB, CH, CM, CA, CV, WH } from './config.js';

const pow2 = (n) => { let p = 1; while (p < n) p <<= 1; return p; };

// ---------------- luz local de um chunk ----------------
let localQ = null;
export function computeLocalLight(blocks, light) {
  const size = pow2(CV * 2);
  if (!localQ || localQ.length !== size) localQ = new Int32Array(size);
  const Q = localQ, M = size - 1, YS = CB * 2;
  light.fill(0);
  let tail = 0;
  // 1) colunas de céu
  const bottoms = new Int16Array(CA); let maxBottom = 0;
  for (let lz = 0; lz < CH; lz++) for (let lx = 0; lx < CH; lx++) {
    let y = WH - 1;
    for (; y >= 0; y--) {
      const i = lx | (lz << CB) | (y << YS); const id = blocks[i];
      if (IS_OPAQUE[id]) break;
      const a = LIGHT_ATTEN[id];
      if (a) { light[i] = (14 - a) << 4; Q[tail++ & M] = i; break; }
      light[i] = 0xf0;
    }
    const b = y + 1; bottoms[lx + lz * CH] = b; if (b > maxBottom) maxBottom = b;
  }
  const yTop = Math.min(maxBottom + 1, WH - 1);
  for (let lz = 0; lz < CH; lz++) for (let lx = 0; lx < CH; lx++) {
    for (let y = bottoms[lx + lz * CH]; y <= yTop; y++) { const i = lx | (lz << CB) | (y << YS); if (light[i] >> 4) Q[tail++ & M] = i; }
  }
  bfsLocal(blocks, light, Q, M, 0, tail, true);
  // 2) emissores
  tail = 0;
  for (let i = 0; i < CV; i++) { const e = LIGHT_EMIT[blocks[i]]; if (e) { light[i] = (light[i] & 0xf0) | e; Q[tail++ & M] = i; } }
  bfsLocal(blocks, light, Q, M, 0, tail, false);
}

function bfsLocal(blocks, light, Q, M, head, tail, sky) {
  const YS = CB * 2, YMAX = WH - 1;
  while (head < tail) {
    const i = Q[head++ & M]; const v = light[i]; const L = sky ? v >> 4 : v & 15;
    if (L <= 1) continue;
    const x = i & CM, z = (i >> CB) & CM, y = i >> YS;
    for (let f = 0; f < 6; f++) {
      let j;
      if (f === 0) { if (x === CM) continue; j = i + 1; } else if (f === 1) { if (x === 0) continue; j = i - 1; }
      else if (f === 2) { if (y === YMAX) continue; j = i + CA; } else if (f === 3) { if (y === 0) continue; j = i - CA; }
      else if (f === 4) { if (z === CM) continue; j = i + CH; } else { if (z === 0) continue; j = i - CH; }
      const id = blocks[j]; if (IS_OPAQUE[id]) continue;
      const a = LIGHT_ATTEN[id];
      const nl = sky && f === 3 && L === 15 && !a ? 15 : L - 1 - a;
      if (nl <= 0) continue;
      const nv = light[j];
      if (sky) { if (nl > nv >> 4) { light[j] = (nv & 15) | (nl << 4); Q[tail++ & M] = j; } }
      else if (nl > (nv & 15)) { light[j] = (nv & 0xf0) | nl; Q[tail++ & M] = j; }
    }
  }
}

// ---------------- luz entre chunks (thread principal) ----------------
const DX = [1, -1, 0, 0, 0, 0], DY = [0, 0, 1, -1, 0, 0], DZ = [0, 0, 0, 0, 1, -1];

export class LightEngine {
  // world: { chunkAt(x, z) -> chunk aceso ou null, markLight(chunk, x, y, z) }
  constructor(world) {
    this.w = world;
    this.SIZE = 1 << 18; this.M = this.SIZE - 1;
    this.addQ = new Int32Array(this.SIZE * 3);
    this.remQ = new Int32Array(this.SIZE * 4);
    this.changed = 0;
  }
  get(c, x, y, z, sky) { const v = c.light[(x & CM) | ((z & CM) << CB) | (y << (CB * 2))]; return sky ? v >> 4 : v & 15; }
  set(c, x, y, z, sky, L) {
    const i = (x & CM) | ((z & CM) << CB) | (y << (CB * 2)); const v = c.light[i];
    c.light[i] = sky ? (v & 15) | (L << 4) : (v & 0xf0) | L;
    this.changed++; this.w.markLight(c, x, y, z);
  }

  // Funde a luz de um chunk recém-aceso com os vizinhos já acesos (nos dois sentidos). Só semeia os pares de
  // células de borda em que um lado ainda pode iluminar o outro, por isso o custo é proporcional à diferença.
  mergeBorders(c) {
    const X0 = c.cx * CH, Z0 = c.cz * CH, YS = CB * 2;
    const sides = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const sky of [true, false]) {
      let tail = 0; const Q = this.addQ, M = this.M;
      const push = (x, y, z) => { const p = (tail & M) * 3; Q[p] = x; Q[p + 1] = y; Q[p + 2] = z; tail++; };
      for (const [dx, dz] of sides) {
        const n = this.w.chunkAt(X0 + (dx > 0 ? CH : dx < 0 ? -1 : 0), Z0 + (dz > 0 ? CH : dz < 0 ? -1 : 0)); if (!n || n === c) continue;
        for (let k = 0; k < CH; k++) {
          const lx = dx > 0 ? CM : dx < 0 ? 0 : k, lz = dz > 0 ? CM : dz < 0 ? 0 : k;      // célula em c
          const nx = dx > 0 ? 0 : dx < 0 ? CM : k, nz = dz > 0 ? 0 : dz < 0 ? CM : k;      // célula vizinha em n
          for (let y = 0; y < WH; y++) {
            const i = lx | (lz << CB) | (y << YS), j = nx | (nz << CB) | (y << YS);
            const cv = sky ? c.light[i] >> 4 : c.light[i] & 15, nv = sky ? n.light[j] >> 4 : n.light[j] & 15;
            if (cv === nv) continue;
            const ic = c.blocks[i], inb = n.blocks[j];
            if (cv > nv + 1 && !IS_OPAQUE[inb] && cv - 1 - LIGHT_ATTEN[inb] > nv) push(X0 + lx, y, Z0 + lz);
            else if (nv > cv + 1 && !IS_OPAQUE[ic] && nv - 1 - LIGHT_ATTEN[ic] > cv) push(n.cx * CH + nx, y, n.cz * CH + nz);
          }
        }
      }
      this.bfsAdd(tail, sky);
    }
  }

  bfsAdd(tail, sky) {
    const Q = this.addQ, M = this.M; let head = 0;
    const push = (x, y, z) => { const p = (tail & M) * 3; Q[p] = x; Q[p + 1] = y; Q[p + 2] = z; tail++; };
    while (head < tail) {
      const p = (head & M) * 3; const x = Q[p], y = Q[p + 1], z = Q[p + 2]; head++;
      const c = this.w.chunkAt(x, z); if (!c) continue;
      const L = this.get(c, x, y, z, sky); if (L <= 1) continue;
      for (let f = 0; f < 6; f++) {
        const nx = x + DX[f], ny = y + DY[f], nz = z + DZ[f];
        if (ny < 0 || ny >= WH) continue;
        const n = (f === 2 || f === 3) ? c : this.w.chunkAt(nx, nz); if (!n) continue;
        const id = n.blocks[(nx & CM) | ((nz & CM) << CB) | (ny << (CB * 2))];
        if (IS_OPAQUE[id]) continue;
        const a = LIGHT_ATTEN[id];
        const nl = sky && f === 3 && L === 15 && !a ? 15 : L - 1 - a;
        if (nl > this.get(n, nx, ny, nz, sky)) { this.set(n, nx, ny, nz, sky, nl); push(nx, ny, nz); }
      }
    }
  }

  // Atualização incremental depois de o bloco (x,y,z) mudar. Devolve o nº de células alteradas.
  update(x, y, z) {
    this.changed = 0;
    const c0 = this.w.chunkAt(x, z); if (!c0) return 0;
    const id0 = c0.blocks[(x & CM) | ((z & CM) << CB) | (y << (CB * 2))];
    for (const sky of [true, false]) {
      const R = this.remQ, A = this.addQ, M = this.M; let rh = 0, rt = 0, at = 0;
      const pushR = (px, py, pz, L) => { const p = (rt & M) * 4; R[p] = px; R[p + 1] = py; R[p + 2] = pz; R[p + 3] = L; rt++; };
      const pushA = (px, py, pz) => { const p = (at & M) * 3; A[p] = px; A[p + 1] = py; A[p + 2] = pz; at++; };
      const old = this.get(c0, x, y, z, sky);
      if (old) { this.set(c0, x, y, z, sky, 0); pushR(x, y, z, old); }
      // 1) remoção: apaga tudo o que dependia da luz antiga
      while (rh < rt) {
        const p = (rh & M) * 4; const px = R[p], py = R[p + 1], pz = R[p + 2], L = R[p + 3]; rh++;
        for (let f = 0; f < 6; f++) {
          const nx = px + DX[f], ny = py + DY[f], nz = pz + DZ[f];
          if (ny < 0 || ny >= WH) continue;
          const n = this.w.chunkAt(nx, nz); if (!n) continue;
          const nv = this.get(n, nx, ny, nz, sky); if (!nv) continue;
          if (nv < L || (sky && f === 3 && L === 15 && nv === 15)) {
            this.set(n, nx, ny, nz, sky, 0); pushR(nx, ny, nz, nv);
            const nid = n.blocks[(nx & CM) | ((nz & CM) << CB) | (ny << (CB * 2))];
            if (!sky && LIGHT_EMIT[nid]) { this.set(n, nx, ny, nz, false, LIGHT_EMIT[nid]); pushA(nx, ny, nz); }
            if (sky && ny === WH - 1 && !IS_OPAQUE[nid]) { this.set(n, nx, ny, nz, true, LIGHT_ATTEN[nid] ? 14 - LIGHT_ATTEN[nid] : 15); pushA(nx, ny, nz); }
          } else pushA(nx, ny, nz);
        }
      }
      // 2) fontes na própria célula
      if (!sky && LIGHT_EMIT[id0]) { this.set(c0, x, y, z, false, LIGHT_EMIT[id0]); pushA(x, y, z); }
      if (sky && y === WH - 1 && !IS_OPAQUE[id0]) { this.set(c0, x, y, z, true, LIGHT_ATTEN[id0] ? 14 - LIGHT_ATTEN[id0] : 15); pushA(x, y, z); }
      if (!IS_OPAQUE[id0]) for (let f = 0; f < 6; f++) {
        const nx = x + DX[f], ny = y + DY[f], nz = z + DZ[f]; if (ny < 0 || ny >= WH) continue;
        const n = this.w.chunkAt(nx, nz); if (n && this.get(n, nx, ny, nz, sky) > 1) pushA(nx, ny, nz);
      }
      // 3) repropagação
      this.bfsAdd(at, sky);
    }
    return this.changed;
  }
}
