// Mesher de secções (CH x 16 x CH) com greedy meshing. Puro JS + TypedArrays: corre no Web Worker
// (e no thread principal para edições urgentes). Não depende de three.js.
//
// Formato de vértice compacto (18 bytes, bom para GPUs móveis):
//   position  Uint16 x3  em 1/16 de bloco, relativo à origem da secção
//   uv        Uint16 x2  em 1/16 de tile, coordenadas LOCAIS (podem passar de 1 -> o shader repete o tile)
//   light     Uint8  x4  normalizado: céu, bloco, AO*sombra da face, balanço (plantas)
//   tint      Uint8  x4  normalizado: rgb do bioma/bloco + índice do tile no atlas (a)
// Só são geradas faces visíveis (vizinho não opaco). Faces coplanares adjacentes com o mesmo bloco e tint são
// fundidas (greedy) quando têm o mesmo padrão de luz/AO nos 4 cantos E esse padrão é constante na direção da
// fusão: assim a interpolação bilinear do quad fundido é exatamente igual à das faces originais (sem artefactos
// de AO). Ex.: uma parede com AO só junto ao chão funde-se na horizontal, não na vertical.
import { BLOCKS, B, IS_OPAQUE, tileIndex } from '../blocks.js';
import { CH, WH, SEC } from './config.js';
import { BIOMES } from '../worldgen.js';
import { hexToRgb } from '../util.js';

export const BUCKETS = ['opaque', 'cutout', 'water'];

// face: normal, cantos (em 0/1), sombra fixa, tile
const FACES = [
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], shade: 0.62, tex: 'side' },
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: 0.62, tex: 'side' },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1.0, tex: 'top' },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.5, tex: 'bottom' },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.8, tex: 'side' },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.8, tex: 'side' },
];
// eixos do plano de cada face: [eixo u, eixo v] (0=x, 1=y, 2=z)
const PLANE = [[2, 1], [2, 1], [0, 2], [0, 2], [0, 1], [0, 1]];
const PU = PLANE.map((p) => p[0]), PV = PLANE.map((p) => p[1]);
const AO_CURVE = [0.48, 0.66, 0.83, 1.0];
const CROSS = [[[0.15, 0, 0.15], [0.85, 0, 0.85], [0.85, 1, 0.85], [0.15, 1, 0.15]], [[0.15, 0, 0.85], [0.85, 0, 0.15], [0.85, 1, 0.15], [0.15, 1, 0.85]]];

// ---- tabelas por bloco ----
const NB = 256;
const FACE_TILE = new Uint8Array(NB * 6);
const KIND = new Uint8Array(NB); // 0 ar, 1 cubo opaco, 2 cubo cutout, 3 líquido, 4 forma, 5 cruz
const BUCKET = new Uint8Array(NB);
const SWAY = new Uint8Array(NB);
const TINT = new Int32Array(NB).fill(-1); // -1 branco, -2 bioma, >=0 rgb
for (const d of BLOCKS) {
  if (!d.id) continue;
  const t = d.tex || { top: 'stone', side: 'stone', bottom: 'stone' };
  for (let f = 0; f < 6; f++) FACE_TILE[d.id * 6 + f] = tileIndex(t[FACES[f].tex]) | 0;
  KIND[d.id] = d.cross ? 5 : d.shape ? 4 : d.liquid ? 3 : d.cutout ? 2 : 1;
  BUCKET[d.id] = d.liquid ? (d.id === B.lava ? 0 : 2) : d.cutout || d.cross ? 1 : 0;
  if (d.tint === 'grass') TINT[d.id] = -2; else if (d.tint) { const [r, g, b] = hexToRgb(d.tint); TINT[d.id] = r | (g << 8) | (b << 16); }
}
for (const k of ['tallgrass', 'flower_red', 'flower_blue', 'flower_yellow', 'reeds']) SWAY[B[k]] = 255;

// ---- construtor de buffers com crescimento ----
class Buf {
  constructor() { this.cap = 0; this.n = 0; this.grow(1024); }
  grow(cap) {
    const o = this;
    const np = new Uint16Array(cap * 3), nu = new Uint16Array(cap * 2), nl = new Uint8Array(cap * 4), nt = new Uint8Array(cap * 4);
    if (o.pos) { np.set(o.pos); nu.set(o.uv); nl.set(o.light); nt.set(o.tint); }
    o.pos = np; o.uv = nu; o.light = nl; o.tint = nt; o.cap = cap;
  }
  reset() { this.n = 0; this.flips = []; this.min = [1e9, 1e9, 1e9]; this.max = [-1e9, -1e9, -1e9]; }
  // q: 4 vértices [x,y,z,u,v] (em blocos), L: 4 x [céu, bloco, ao, balanço] (0..255)
  quad(q, L, tint, tile, flip) {
    if (this.n + 4 > this.cap) this.grow(this.cap * 2);
    const b = this.n;
    for (let k = 0; k < 4; k++) {
      const v = q[k], i = b + k;
      const px = Math.round(v[0] * 16), py = Math.round(v[1] * 16), pz = Math.round(v[2] * 16);
      this.pos[i * 3] = px; this.pos[i * 3 + 1] = py; this.pos[i * 3 + 2] = pz;
      if (px < this.min[0]) this.min[0] = px; if (py < this.min[1]) this.min[1] = py; if (pz < this.min[2]) this.min[2] = pz;
      if (px > this.max[0]) this.max[0] = px; if (py > this.max[1]) this.max[1] = py; if (pz > this.max[2]) this.max[2] = pz;
      this.uv[i * 2] = Math.round(v[3] * 16); this.uv[i * 2 + 1] = Math.round(v[4] * 16);
      const l = L[k]; this.light[i * 4] = l[0]; this.light[i * 4 + 1] = l[1]; this.light[i * 4 + 2] = l[2]; this.light[i * 4 + 3] = l[3];
      this.tint[i * 4] = tint & 255; this.tint[i * 4 + 1] = (tint >> 8) & 255; this.tint[i * 4 + 2] = (tint >> 16) & 255; this.tint[i * 4 + 3] = tile;
    }
    this.flips.push(flip ? 1 : 0);
    this.n += 4;
  }
  // copia para arrays exatos (transferíveis)
  finish() {
    if (!this.n) return null;
    const nv = this.n, nq = nv >> 2;
    const index = nv > 65535 ? new Uint32Array(nq * 6) : new Uint16Array(nq * 6);
    for (let q = 0; q < nq; q++) {
      const b = q * 4, o = q * 6;
      if (this.flips[q]) { index[o] = b + 1; index[o + 1] = b + 2; index[o + 2] = b + 3; index[o + 3] = b + 1; index[o + 4] = b + 3; index[o + 5] = b; }
      else { index[o] = b; index[o + 1] = b + 1; index[o + 2] = b + 2; index[o + 3] = b; index[o + 4] = b + 2; index[o + 5] = b + 3; }
    }
    return {
      pos: this.pos.slice(0, nv * 3), uv: this.uv.slice(0, nv * 2), light: this.light.slice(0, nv * 4), tint: this.tint.slice(0, nv * 4), index,
      min: this.min.map((v) => v / 16), max: this.max.map((v) => v / 16), quads: nq,
    };
  }
}
const bufs = [new Buf(), new Buf(), new Buf()];

// máscaras greedy reutilizáveis (por face: chave A = id | padrão de luz, chave B = tint)
let maskA = null, maskB = null, maskCH = 0;
let patL = new Uint8Array(12 * 256), patF = new Uint8Array(256); // tabela de padrões de luz (4 cantos x céu/bloco/ao)

// uv local de um canto r (offset dentro do quad, em blocos) com extensão E por eixo
function faceUV(f, rx, ry, rz, Ex, Ey, Ez, out) {
  switch (f) {
    case 0: out[0] = Ez - rz; out[1] = ry; break;
    case 1: out[0] = rz; out[1] = ry; break;
    case 2: out[0] = rx; out[1] = Ez - rz; break;
    case 3: out[0] = rx; out[1] = rz; break;
    case 4: out[0] = rx; out[1] = ry; break;
    default: out[0] = Ex - rx; out[1] = ry;
  }
}

/**
 * job: { blocks, light: Uint8Array do volume acolchoado (CH+2) x (CH+2) x ny a partir de y0,
 *        y0, ny, biomes: Uint8Array(CH*CH), sections: [s, ...], greedy?: false para desligar a fusão }
 * devolve: [{ s, buckets: [geo|null, geo|null, geo|null] }]
 */
export function meshSections(job) {
  const { blocks: pad, light: lpad, y0, ny, biomes } = job; const greedy = job.greedy !== false;
  const P = CH + 2, PP = P * P;
  if (maskCH !== CH) { maskA = new Uint32Array(6 * CH * SEC * CH); maskB = new Uint32Array(6 * CH * SEC * CH); maskCH = CH; }
  const pi = (x, y, z) => (x + 1) + (z + 1) * P + (y - y0) * PP;
  const g = (x, y, z) => (y < 0 || y >= WH || y < y0 || y >= y0 + ny ? 0 : pad[pi(x, y, z)]);
  const gl = (x, y, z) => (y >= WH ? 0xf0 : y < 0 || y < y0 || y >= y0 + ny ? 0 : lpad[pi(x, y, z)]);
  const biomeTint = new Int32Array(CH * CH);
  for (let i = 0; i < CH * CH; i++) { const c = BIOMES[biomes[i]].grass; biomeTint[i] = c[0] | (c[1] << 8) | (c[2] << 16); }
  const tintOf = (id, x, z) => { const t = TINT[id]; return t === -1 ? 0xffffff : t === -2 ? biomeTint[x + z * CH] : t; };

  const q = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0]];
  const L = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  const uvo = [0, 0];
  const out = [];
  const FS = CH * SEC * CH; // tamanho da máscara de cada face (= volume da secção)

  for (const s of job.sections) {
    const sy0 = s * SEC;
    for (const b of bufs) b.reset();
    maskA.fill(0);
    let greedyFaces = 0;
    const patMap = new Map(); let patN = 0;

    for (let ly = 0; ly < SEC; ly++) {
      const y = sy0 + ly;
      for (let z = 0; z < CH; z++) for (let x = 0; x < CH; x++) {
        const id = pad[pi(x, y, z)]; if (!id) continue;
        const kind = KIND[id]; const buf = bufs[BUCKET[id]];
        const tint = tintOf(id, x, z);
        if (kind === 5) { // planta / tocha em cruz
          const l = lpad[pi(x, y, z)]; const sky = Math.round(((l >> 4) / 15) * 255), bl = Math.round(((l & 15) / 15) * 255);
          const tile = FACE_TILE[id * 6], sway = SWAY[id];
          for (const dq of CROSS) {
            for (let k = 0; k < 4; k++) {
              const v = q[k]; v[0] = x + dq[k][0]; v[1] = ly + dq[k][1]; v[2] = z + dq[k][2]; v[3] = k === 0 || k === 3 ? 0 : 1; v[4] = k < 2 ? 0 : 1;
              const lk = L[k]; lk[0] = sky; lk[1] = bl; lk[2] = 230; lk[3] = k >= 2 ? sway : 0;
            }
            buf.quad(q, L, tint, tile, false);
          }
          continue;
        }
        const d = BLOCKS[id]; const sh = kind === 4 ? d.shape : null; const liquid = kind === 3;
        for (let f = 0; f < 6; f++) {
          const F = FACES[f]; const nx = x + F.n[0], nyy = y + F.n[1], nz = z + F.n[2];
          if (nyy < 0) continue;
          const nid = g(nx, nyy, nz);
          if (sh) {
            const atEdge = (f === 0 && sh[3] === 16) || (f === 1 && sh[0] === 0) || (f === 2 && sh[4] === 16) || (f === 3 && sh[1] === 0) || (f === 4 && sh[5] === 16) || (f === 5 && sh[2] === 0);
            if (atEdge && IS_OPAQUE[nid]) continue;
          } else if (liquid) {
            if (nid === id || IS_OPAQUE[nid]) continue;
            if (id === B.water && nid === B.ice) continue;
          } else if (kind === 2) {
            if (nid === id || IS_OPAQUE[nid]) continue;
          } else if (IS_OPAQUE[nid]) continue;

          const tile = FACE_TILE[id * 6 + f];
          const topLow = liquid && f !== 3 && g(x, y + 1, z) !== id;
          const smoothL = kind === 1;
          const nCellL = gl(nx, nyy, nz);
          // luz por canto
          for (let k = 0; k < 4; k++) {
            const cp = F.c[k]; const lk = L[k];
            if (smoothL) {
              const ax = F.n[0] ? 0 : cp[0] ? 1 : -1, ay = F.n[1] ? 0 : cp[1] ? 1 : -1, az = F.n[2] ? 0 : cp[2] ? 1 : -1;
              let s1x = nx, s1y = nyy, s1z = nz, s2x = nx, s2y = nyy, s2z = nz;
              if (F.n[0]) { s1y += ay; s2z += az; } else if (F.n[1]) { s1x += ax; s2z += az; } else { s1x += ax; s2y += ay; }
              const c2x = nx + ax, c2y = nyy + ay, c2z = nz + az;
              const o1 = IS_OPAQUE[g(s1x, s1y, s1z)], o2 = IS_OPAQUE[g(s2x, s2y, s2z)], o3 = IS_OPAQUE[g(c2x, c2y, c2z)];
              const ao = o1 && o2 ? 0 : 3 - (o1 + o2 + o3);
              let ss = nCellL >> 4, bb = nCellL & 15, cnt = 1;
              if (!o1) { const l = gl(s1x, s1y, s1z); ss += l >> 4; bb += l & 15; cnt++; }
              if (!o2) { const l = gl(s2x, s2y, s2z); ss += l >> 4; bb += l & 15; cnt++; }
              if (!o3 && !(o1 && o2)) { const l = gl(c2x, c2y, c2z); ss += l >> 4; bb += l & 15; cnt++; }
              lk[0] = Math.round((ss / cnt / 15) * 255); lk[1] = Math.round((bb / cnt / 15) * 255); lk[2] = Math.round(F.shade * AO_CURVE[ao] * 255); lk[3] = 0;
            } else {
              const own = sh ? lpad[pi(x, y, z)] : 0;
              lk[0] = Math.round((Math.max(nCellL >> 4, own >> 4) / 15) * 255); lk[1] = Math.round((Math.max(nCellL & 15, own & 15) / 15) * 255);
              lk[2] = Math.round(F.shade * 255); lk[3] = 0;
            }
          }
          const greedyOK = greedy && !sh && !(topLow && f !== 2);
          if (greedyOK) {
            // padrão de luz dos 4 cantos (ordem de F.c) -> índice numa tabela por secção
            const k1 = L[0][0] | (L[0][1] << 8) | (L[0][2] << 16), k2 = L[1][0] | (L[1][1] << 8) | (L[1][2] << 16);
            const k3 = L[2][0] | (L[2][1] << 8) | (L[2][2] << 16), k4 = L[3][0] | (L[3][1] << 8) | (L[3][2] << 16);
            // caso comum (luz uniforme): chave numérica; com gradiente: chave de texto
            const pk = k1 === k2 && k1 === k3 && k1 === k4 ? k1 : k1 + ',' + k2 + ',' + k3 + ',' + k4;
            let pidx = patMap.get(pk);
            if (pidx === undefined) {
              pidx = patN++; patMap.set(pk, pidx);
              if (patL.length < patN * 12) { const nl = new Uint8Array(patL.length * 2); nl.set(patL); patL = nl; const nf = new Uint8Array(patF.length * 2); nf.set(patF); patF = nf; }
              for (let k = 0; k < 4; k++) { patL[pidx * 12 + k * 3] = L[k][0]; patL[pidx * 12 + k * 3 + 1] = L[k][1]; patL[pidx * 12 + k * 3 + 2] = L[k][2]; }
              // constante ao longo de u: cantos com o mesmo v têm valores iguais; idem para v
              const au = PU[f], av = PV[f]; const kv = [k1, k2, k3, k4];
              let cu = 1, cv = 1;
              for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) {
                const ca = F.c[a], cb = F.c[b];
                if (ca[av] === cb[av] && kv[a] !== kv[b]) cu = 0;
                if (ca[au] === cb[au] && kv[a] !== kv[b]) cv = 0;
              }
              patF[pidx] = cu | (cv << 1);
            }
            // coordenadas (u, v, fatia) desta face na máscara da face f
            const au = PU[f], av = PV[f];
            const cu = au === 0 ? x : au === 1 ? ly : z, cv = av === 0 ? x : av === 1 ? ly : z;
            const slice = f < 2 ? x : f < 4 ? ly : z;
            const U = au === 1 ? SEC : CH, V = av === 1 ? SEC : CH;
            const mi = f * FS + slice * U * V + cv * U + cu;
            maskA[mi] = (id | ((pidx + 1) << 8)) >>> 0;
            maskB[mi] = tint;
            greedyFaces++;
            continue;
          }
          // face individual
          for (let k = 0; k < 4; k++) {
            const cp = F.c[k]; let px = cp[0], py = cp[1], pz = cp[2];
            if (sh) { px = (px ? sh[3] : sh[0]) / 16; py = (py ? sh[4] : sh[1]) / 16; pz = (pz ? sh[5] : sh[2]) / 16; }
            if (topLow && py === 1) py = id === B.lava ? 0.9 : 0.875;
            faceUV(f, px, py, pz, 1, 1, 1, uvo);
            const v = q[k]; v[0] = x + px; v[1] = ly + py; v[2] = z + pz; v[3] = uvo[0]; v[4] = uvo[1];
          }
          const flip = smoothL && L[0][2] + L[2][2] < L[1][2] + L[3][2];
          buf.quad(q, L, tint, tile, flip);
        }
      }
    }

    // ---- passagem greedy ----
    if (greedyFaces) for (let f = 0; f < 6; f++) {
      const [au, av] = PLANE[f]; const F = FACES[f];
      const U = au === 1 ? SEC : CH, V = av === 1 ? SEC : CH, S = f < 2 ? CH : f < 4 ? SEC : CH;
      for (let sl = 0; sl < S; sl++) {
        const base = f * FS + sl * U * V;
        for (let v = 0; v < V; v++) for (let u = 0; u < U; ) {
          const i0 = base + v * U + u; const ka = maskA[i0];
          if (!ka) { u++; continue; }
          const kb = maskB[i0];
          const pidx = (ka >>> 8) - 1, pf = patF[pidx];
          let w = 1; if (pf & 1) while (u + w < U && maskA[i0 + w] === ka && maskB[i0 + w] === kb) w++;
          let h = 1;
          if (pf & 2) grow: while (v + h < V) {
            const row = base + (v + h) * U + u;
            for (let k = 0; k < w; k++) if (maskA[row + k] !== ka || maskB[row + k] !== kb) break grow;
            h++;
          }
          for (let dv = 0; dv < h; dv++) maskA.fill(0, base + (v + dv) * U + u, base + (v + dv) * U + u + w);
          // canto mínimo do quad e extensões por eixo
          const pos = [0, 0, 0], E = [1, 1, 1];
          pos[au] = u; pos[av] = v; pos[f < 2 ? 0 : f < 4 ? 1 : 2] = sl; E[au] = w; E[av] = h;
          const id = ka & 255;
          const liquid = KIND[id] === 3;
          for (let k = 0; k < 4; k++) {
            const cp = F.c[k]; const rx = cp[0] * E[0], ry = cp[1] * E[1], rz = cp[2] * E[2];
            let yy = pos[1] + ry;
            if (liquid && f === 2) yy = pos[1] + (id === B.lava ? 0.9 : 0.875);
            faceUV(f, rx, ry, rz, E[0], E[1], E[2], uvo);
            const vq = q[k]; vq[0] = pos[0] + rx; vq[1] = yy; vq[2] = pos[2] + rz; vq[3] = uvo[0]; vq[4] = uvo[1];
            const lk = L[k], o = pidx * 12 + k * 3; lk[0] = patL[o]; lk[1] = patL[o + 1]; lk[2] = patL[o + 2]; lk[3] = 0;
          }
          bufs[BUCKET[id]].quad(q, L, kb, FACE_TILE[id * 6 + f], KIND[id] === 1 && L[0][2] + L[2][2] < L[1][2] + L[3][2]);
          u += w;
        }
      }
    }
    out.push({ s, buckets: bufs.map((b) => b.finish()) });
  }
  return out;
}

// Monta o volume acolchoado (CH+2)^2 x ny para as secções pedidas a partir do chunk e dos 8 vizinhos.
// getChunk(dx, dz) -> chunk vizinho (ou null). Cópia por linhas contíguas em x (rápida).
export function buildPad(getChunk, sections) {
  const P = CH + 2, PP = P * P;
  let s0 = 99, s1 = -1; for (const s of sections) { if (s < s0) s0 = s; if (s > s1) s1 = s; }
  const y0 = Math.max(0, s0 * SEC - 1), y1 = Math.min(WH - 1, s1 * SEC + SEC);
  const ny = y1 - y0 + 1;
  const blocks = new Uint8Array(PP * ny), light = new Uint8Array(PP * ny);
  const YS = Math.log2(CH) * 2, ZS = Math.log2(CH);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const n = getChunk(a, b);
    const xs = a === -1 ? CH - 1 : 0, xe = a === 1 ? 0 : CH - 1, zs = b === -1 ? CH - 1 : 0, ze = b === 1 ? 0 : CH - 1;
    const len = xe - xs + 1;
    for (let y = y0; y <= y1; y++) for (let lz = zs; lz <= ze; lz++) {
      const t = (xs + a * CH + 1) + (lz + b * CH + 1) * P + (y - y0) * PP;
      if (n) {
        const i = xs | (lz << ZS) | (y << YS);
        if (len === 1) { blocks[t] = n.blocks[i]; light[t] = n.light[i]; }
        else { blocks.set(n.blocks.subarray(i, i + len), t); light.set(n.light.subarray(i, i + len), t); }
      } else { blocks.fill(B.stone, t, t + len); }
    }
  }
  return { blocks, light, y0, ny };
}
