// Armazenamento de chunks, iluminação (céu + blocos, BFS), meshing com AO suave e shaders.
import * as THREE from '../vendor/three.module.min.js';
import { BLOCKS, B, IS_OPAQUE, IS_SOLID, LIGHT_EMIT, atlasCanvas, tileUV, tileAverage } from './blocks.js';
import { WorldGen, CH, WH, SEA, idx, BIOMES, BI } from './worldgen.js';
import { G, Events } from './game.js';
import { hexToRgb } from './util.js';

export { CH, WH, SEA };
const GENERATED = 1, LIT = 2;
const ck = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768);

export class Chunk {
  constructor(cx, cz) {
    this.cx = cx; this.cz = cz;
    this.blocks = new Uint8Array(CH * CH * WH);
    this.light = new Uint8Array(CH * CH * WH); // alto nibble = céu, baixo = bloco
    this.biomes = new Uint8Array(256);
    this.markers = []; this.state = 0; this.dirty = true; this.meshes = []; this.mapImg = null;
  }
}

// ---------- shader do terreno ----------
const VERT = `
attribute vec4 lightData; attribute vec3 tint;
varying vec2 vUv; varying vec4 vL; varying vec3 vTint; varying float vFog; varying vec3 vWorld;
uniform float uTime;
void main(){
  vUv = uv; vL = lightData; vTint = tint;
  vec3 p = position;
  #ifdef WATER
  p.y += sin(uTime*1.6 + (modelMatrix*vec4(p,1.)).x*0.8 + (modelMatrix*vec4(p,1.)).z*0.6)*0.035 - 0.04;
  #endif
  #ifdef CUTOUT
  if (lightData.w > 0.5) { vec4 wp = modelMatrix*vec4(p,1.); p.x += sin(uTime*1.3 + wp.x*0.7 + wp.z*0.4)*0.04*lightData.w; p.z += cos(uTime*1.1 + wp.z*0.6)*0.04*lightData.w; }
  #endif
  vec4 wp = modelMatrix*vec4(p,1.); vWorld = wp.xyz;
  vec4 mv = viewMatrix*wp; vFog = -mv.z; gl_Position = projectionMatrix*mv;
}`;
const FRAG = `
uniform sampler2D uAtlas; uniform float uDaylight; uniform vec3 uSkyTint; uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar;
uniform vec3 uDynPos; uniform float uDynRadius; uniform float uNight; uniform float uTime; uniform float uUnder;
varying vec2 vUv; varying vec4 vL; varying vec3 vTint; varying float vFog; varying vec3 vWorld;
float curve(float l){ return pow(0.82, (1.0-l)*15.0); }
void main(){
  vec4 c = texture2D(uAtlas, vUv);
  #ifdef CUTOUT
  if (c.a < 0.5) discard;
  #endif
  if (c.a > 0.95 && c.a < 0.995) c.rgb *= vTint;
  float sky = curve(vL.x) * uDaylight;
  float dyn = 0.0;
  if (uDynRadius > 0.0) { float d = distance(vWorld, uDynPos); dyn = clamp(1.0 - d/uDynRadius, 0.0, 1.0); }
  float bl = curve(max(vL.y, dyn));
  vec3 lc = max(uSkyTint*sky, vec3(1.0,0.84,0.62)*bl*1.05);
  lc = max(lc, vec3(0.035 + uNight*0.45));
  vec3 col = c.rgb * lc * vL.z;
  float f = clamp((vFog - uFogNear)/(uFogFar-uFogNear), 0.0, 1.0);
  col = mix(col, uFogColor, f*f*(3.0-2.0*f));
  #ifdef WATER
  gl_FragColor = vec4(col, mix(0.78, 0.92, uUnder));
  #else
  gl_FragColor = vec4(col, 1.0);
  #endif
}`;

export const terrainUniforms = {
  uAtlas: { value: null }, uDaylight: { value: 1 }, uSkyTint: { value: new THREE.Color(1, 1, 1) },
  uFogColor: { value: new THREE.Color(0.7, 0.8, 1) }, uFogNear: { value: 40 }, uFogFar: { value: 90 },
  uDynPos: { value: new THREE.Vector3() }, uDynRadius: { value: 0 }, uNight: { value: 0 }, uTime: { value: 0 }, uUnder: { value: 0 },
};
let materials = null;
function makeMaterials() {
  const tex = new THREE.CanvasTexture(atlasCanvas);
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.NoColorSpace;
  terrainUniforms.uAtlas.value = tex;
  const mk = (defines, o) => new THREE.ShaderMaterial(Object.assign({ uniforms: terrainUniforms, vertexShader: VERT, fragmentShader: FRAG, defines }, o));
  materials = {
    opaque: mk({}, {}),
    cutout: mk({ CUTOUT: 1 }, { side: THREE.DoubleSide }),
    water: mk({ WATER: 1 }, { transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    atlas: tex,
  };
  return materials;
}
export function getMaterials() { return materials || makeMaterials(); }

// ---------- faces ----------
const FACES = [
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], uv: (p) => [1 - p[2], p[1]], shade: 0.62, tex: 'side' },
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], uv: (p) => [p[2], p[1]], shade: 0.62, tex: 'side' },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], uv: (p) => [p[0], 1 - p[2]], shade: 1.0, tex: 'top' },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], uv: (p) => [p[0], p[2]], shade: 0.5, tex: 'bottom' },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], uv: (p) => [p[0], p[1]], shade: 0.8, tex: 'side' },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], uv: (p) => [1 - p[0], p[1]], shade: 0.8, tex: 'side' },
];
const AO_CURVE = [0.48, 0.66, 0.83, 1.0];
const uvCache = {};
const tuv = (name) => uvCache[name] || (uvCache[name] = tileUV(name));

class MeshBuf {
  constructor() { this.pos = []; this.uv = []; this.light = []; this.tint = []; this.idx = []; this.n = 0; }
  quad(verts, uvs, lights, tint, flip) {
    const b = this.n;
    for (let i = 0; i < 4; i++) {
      this.pos.push(verts[i][0], verts[i][1], verts[i][2]);
      this.uv.push(uvs[i][0], uvs[i][1]);
      const L = lights[i]; this.light.push(L[0], L[1], L[2], L[3] || 0);
      this.tint.push(tint[0], tint[1], tint[2]);
    }
    if (flip) this.idx.push(b + 1, b + 2, b + 3, b + 1, b + 3, b); else this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    this.n += 4;
  }
  build() {
    if (!this.n) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('lightData', new THREE.BufferAttribute(new Uint8Array(this.light.map((v) => Math.round(v * 255))), 4, true));
    g.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(this.tint), 3, true));
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(8, WH / 2, 8), Math.hypot(8, WH / 2, 8));
    return g;
  }
}

export class World {
  constructor(seed, saveData) {
    this.seed = seed; this.gen = new WorldGen(seed);
    this.chunks = new Map();
    this.diffs = new Map(); // chave chunk -> Map(idx -> id)
    this.chests = new Map(); // "x,y,z" -> slots
    this.loot = new Map(); // "x,y,z" -> tier
    this.explored = new Map(); // mapa: chave -> ImageData
    this.group = new THREE.Group();
    this.queue = new Int32Array(3 * (1 << 20)); this.qMask = (1 << 20) - 1;
    getMaterials();
    this.offsets = []; this.lastR = -1;
    if (saveData) {
      for (const [k, arr] of Object.entries(saveData.diffs || {})) { const m = new Map(); for (let i = 0; i < arr.length; i += 2) m.set(arr[i], arr[i + 1]); this.diffs.set(+k, m); }
      for (const [k, v] of Object.entries(saveData.chests || {})) this.chests.set(k, v);
      for (const k of saveData.lootTaken || []) this.loot.set(k, -1);
    }
  }
  serialize() {
    const diffs = {}; for (const [k, m] of this.diffs) { const a = []; for (const [i, id] of m) a.push(i, id); diffs[k] = a; }
    const chests = {}; for (const [k, v] of this.chests) chests[k] = v;
    const lootTaken = []; for (const [k, v] of this.loot) if (v === -1) lootTaken.push(k);
    return { diffs, chests, lootTaken };
  }
  getChunk(cx, cz) { return this.chunks.get(ck(cx, cz)); }
  getBlock(x, y, z) {
    if (y < 0) return B.bedrock; if (y >= WH) return 0;
    const c = this.chunks.get(ck(x >> 4, z >> 4)); if (!c || !c.state) return -1;
    return c.blocks[idx(x & 15, y, z & 15)];
  }
  getLight(x, y, z) {
    if (y >= WH) return { sky: 15, block: 0 }; if (y < 0) return { sky: 0, block: 0 };
    const c = this.chunks.get(ck(x >> 4, z >> 4)); if (!c || c.state < LIT) return { sky: 15, block: 0 };
    const v = c.light[idx(x & 15, y, z & 15)]; return { sky: v >> 4, block: v & 15 };
  }
  biomeAt(x, z) { const c = this.chunks.get(ck(x >> 4, z >> 4)); if (!c) return this.gen.surface(x, z).biome; return c.biomes[(x & 15) + (z & 15) * 16]; }
  isSolid(x, y, z) { const b = this.getBlock(x, y, z); return b === -1 ? true : IS_SOLID[b] === 1; }
  isPlayerPlaced(x, y, z) { const m = this.diffs.get(ck(x >> 4, z >> 4)); return !!(m && m.has(idx(x & 15, y, z & 15)) && m.get(idx(x & 15, y, z & 15)) !== 0); }
  topY(x, z) { for (let y = WH - 1; y > 0; y--) { const b = this.getBlock(x, y, z); if (b > 0 && IS_SOLID[b]) return y; } return 0; }

  setBlock(x, y, z, id, record = true) {
    if (y < 1 || y >= WH) return false;
    const cx = x >> 4, cz = z >> 4; const c = this.chunks.get(ck(cx, cz)); if (!c || c.state < GENERATED) return false;
    const i = idx(x & 15, y, z & 15); const old = c.blocks[i]; if (old === id) return false;
    c.blocks[i] = id;
    if (record) { let m = this.diffs.get(ck(cx, cz)); if (!m) { m = new Map(); this.diffs.set(ck(cx, cz), m); } m.set(i, id); }
    if (old === B.chest && id !== B.chest) { const key = `${x},${y},${z}`; const inv = this.chests.get(key); if (inv) { Events.emit('chestBroken', x, y, z, inv); this.chests.delete(key); } }
    // reilumina vizinhança 3x3
    const set = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const n = this.chunks.get(ck(cx + a, cz + b)); if (n && n.state >= LIT) set.push(n); }
    this.relight(set);
    for (const n of set) n.dirty = true;
    this.meshChunk(c);
    // remesh imediato dos vizinhos se o bloco está na borda
    const lx = x & 15, lz = z & 15;
    if (lx === 0) this.meshNow(cx - 1, cz); if (lx === 15) this.meshNow(cx + 1, cz);
    if (lz === 0) this.meshNow(cx, cz - 1); if (lz === 15) this.meshNow(cx, cz + 1);
    this.updateMapColumn(c, lx, lz);
    return true;
  }
  meshNow(cx, cz) { const c = this.getChunk(cx, cz); if (c && c.state >= LIT && this.neighborsReady(c, LIT)) this.meshChunk(c); }

  // ---------- carregamento ----------
  computeOffsets(R) {
    this.offsets = [];
    for (let x = -R - 2; x <= R + 2; x++) for (let z = -R - 2; z <= R + 2; z++) this.offsets.push([x, z, x * x + z * z]);
    this.offsets.sort((a, b) => a[2] - b[2]); this.lastR = R;
  }
  neighborsReady(c, st) {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { if (!a && !b) continue; const n = this.chunks.get(ck(c.cx + a, c.cz + b)); if (!n || n.state < st) return false; }
    return true;
  }
  update(px, pz, budgetMs = 8) {
    const R = G.settings.renderDist; if (R !== this.lastR) this.computeOffsets(R);
    const pcx = Math.floor(px / 16), pcz = Math.floor(pz / 16); const t0 = performance.now();
    const genR2 = (R + 2) * (R + 2), meshR2 = (R + 0.5) * (R + 0.5);
    let work = 0;
    for (const [ox, oz, d2] of this.offsets) {
      if (d2 > genR2) break;
      const cx = pcx + ox, cz = pcz + oz; const k = ck(cx, cz);
      let c = this.chunks.get(k);
      if (!c) { c = new Chunk(cx, cz); this.chunks.set(k, c); this.generateChunk(c); work++; }
      if (performance.now() - t0 > budgetMs) return work;
    }
    for (const [ox, oz, d2] of this.offsets) {
      if (d2 > (R + 1) * (R + 1) + 1) break;
      const c = this.chunks.get(ck(pcx + ox, pcz + oz));
      if (c && c.state === GENERATED && this.neighborsReady(c, GENERATED)) { this.lightChunk(c); work++; if (performance.now() - t0 > budgetMs) return work; }
    }
    for (const [ox, oz, d2] of this.offsets) {
      if (d2 > meshR2) break;
      const c = this.chunks.get(ck(pcx + ox, pcz + oz));
      if (c && c.state === LIT && c.dirty && this.neighborsReady(c, LIT)) { this.meshChunk(c); work++; if (performance.now() - t0 > budgetMs) return work; }
    }
    // descarrega chunks distantes
    const unR = R + 4;
    for (const [k, c] of this.chunks) {
      if (Math.abs(c.cx - pcx) > unR || Math.abs(c.cz - pcz) > unR) { this.disposeMeshes(c); this.chunks.delete(k); }
      else if ((c.cx - pcx) ** 2 + (c.cz - pcz) ** 2 > (R + 1.5) ** 2 && c.meshes.length) { this.disposeMeshes(c); c.dirty = true; }
    }
    return work;
  }
  generateChunk(c) {
    this.gen.generate(c);
    const m = this.diffs.get(ck(c.cx, c.cz));
    if (m) for (const [i, id] of m) c.blocks[i] = id;
    for (const mk of c.markers) if (mk.type === 'loot') { const key = `${mk.x},${mk.y},${mk.z}`; if (!this.loot.has(key)) this.loot.set(key, mk.tier); }
    c.state = GENERATED;
    this.buildMap(c);
    Events.emit('chunkGenerated', c);
  }
  lightChunk(c) { this.relight([c]); c.state = LIT; c.dirty = true; }
  disposeMeshes(c) { for (const m of c.meshes) { this.group.remove(m); m.geometry.dispose(); } c.meshes = []; }

  // ---------- iluminação ----------
  relight(set) {
    const Q = this.queue, M = this.qMask; let head = 0, tail = 0;
    const inSet = new Set(set);
    const push = (x, y, z) => { const p = (tail & M) * 3; Q[p] = x; Q[p + 1] = y; Q[p + 2] = z; tail++; };
    // canal 0 = céu, 1 = bloco
    for (const c of set) c.light.fill(0);
    for (const c of set) {
      const bl = c.blocks, li = c.light, X0 = c.cx * 16, Z0 = c.cz * 16;
      const bottoms = new Int16Array(256); let maxBottom = 0;
      for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
        let lvl = 15, y = WH - 1;
        for (; y >= 0; y--) {
          const i = idx(lx, y, lz); const id = bl[i];
          if (IS_OPAQUE[id]) break;
          if (id === B.water || id === B.leaves_oak || id === B.leaves_pine || id === B.leaves_birch || id === B.cobweb) lvl -= 2;
          if (lvl <= 0) break;
          li[i] = lvl << 4;
        }
        bottoms[lx + lz * 16] = y + 1; if (y + 1 > maxBottom) maxBottom = y + 1;
      }
      for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
        const b0 = bottoms[lx + lz * 16];
        for (let y = b0; y <= Math.min(maxBottom + 1, WH - 1); y++) if (li[idx(lx, y, lz)] >> 4) push(X0 + lx, y, Z0 + lz);
      }
    }
    this.borderPull(set, inSet, 0, push);
    head = this.bfs(Q, M, head, tail, 0, inSet, () => tail, (x, y, z) => push(x, y, z));
    tail = head; head = 0; tail = 0;
    for (const c of set) {
      const bl = c.blocks, li = c.light, X0 = c.cx * 16, Z0 = c.cz * 16;
      for (let i = 0; i < bl.length; i++) { const e = LIGHT_EMIT[bl[i]]; if (e) { li[i] = (li[i] & 0xf0) | e; push(X0 + (i & 15), i >> 8, Z0 + ((i >> 4) & 15)); } }
    }
    this.borderPull(set, inSet, 1, push);
    this.bfs(Q, M, head, tail, 1, inSet, () => tail, (x, y, z) => push(x, y, z));
  }
  borderPull(set, inSet, ch, push) {
    for (const c of set) {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = this.chunks.get(ck(c.cx + dx, c.cz + dz)); if (!n || inSet.has(n) || n.state < LIT) continue;
        for (let k = 0; k < 16; k++) for (let y = 0; y < WH; y++) {
          const lx = dx === 1 ? 15 : dx === -1 ? 0 : k, lz = dz === 1 ? 15 : dz === -1 ? 0 : k;
          const nx = dx === 1 ? 0 : dx === -1 ? 15 : k, nz = dz === 1 ? 0 : dz === -1 ? 15 : k;
          const nv = n.light[idx(nx, y, nz)]; const nl = ch ? nv & 15 : nv >> 4;
          if (nl <= 1) continue;
          const i = idx(lx, y, lz); if (IS_OPAQUE[c.blocks[i]]) continue;
          const cur = ch ? c.light[i] & 15 : c.light[i] >> 4;
          if (nl - 1 > cur) { c.light[i] = ch ? (c.light[i] & 0xf0) | (nl - 1) : (c.light[i] & 15) | ((nl - 1) << 4); push(c.cx * 16 + lx, y, c.cz * 16 + lz); }
        }
      }
    }
  }
  bfs(Q, M, head, tailInit, ch, inSet, getTail, push) {
    let lastK = null, lastC = null;
    const chunkOf = (x, z) => { const k = ck(x >> 4, z >> 4); if (k === lastK) return lastC; lastK = k; lastC = this.chunks.get(k); return lastC; };
    while (head < getTail()) {
      const p = (head & M) * 3; const x = Q[p], y = Q[p + 1], z = Q[p + 2]; head++;
      const c = chunkOf(x, z); if (!c) continue;
      const v = c.light[idx(x & 15, y, z & 15)]; const L = ch ? v & 15 : v >> 4;
      if (L <= 1) continue;
      for (let f = 0; f < 6; f++) {
        let nx = x, ny = y, nz = z;
        if (f === 0) nx++; else if (f === 1) nx--; else if (f === 2) ny++; else if (f === 3) ny--; else if (f === 4) nz++; else nz--;
        if (ny < 0 || ny >= WH) continue;
        const n = chunkOf(nx, nz); if (!n || n.state < GENERATED) continue;
        if (!inSet.has(n) && n.state < LIT) continue;
        const i = idx(nx & 15, ny, nz & 15); const id = n.blocks[i];
        if (IS_OPAQUE[id]) continue;
        let nl = L - 1; if (id === B.water || id === B.leaves_oak || id === B.leaves_pine || id === B.leaves_birch) nl -= 1;
        const nv = n.light[i]; const cur = ch ? nv & 15 : nv >> 4;
        if (nl > cur) {
          n.light[i] = ch ? (nv & 0xf0) | nl : (nv & 15) | (nl << 4);
          if (!inSet.has(n)) n.dirty = true;
          push(nx, ny, nz);
        }
        chunkOf(x, z);
      }
    }
    return head;
  }

  // ---------- meshing ----------
  meshChunk(c) {
    this.disposeMeshes(c);
    const P = 18; const pad = new Uint8Array(P * P * WH), lpad = new Uint8Array(P * P * WH);
    const pi = (x, y, z) => (x + 1) + (z + 1) * P + y * P * P;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const n = this.chunks.get(ck(c.cx + a, c.cz + b));
      const xs = a === -1 ? 15 : 0, xe = a === 1 ? 0 : 15, zs = b === -1 ? 15 : 0, ze = b === 1 ? 0 : 15;
      for (let lz = zs; lz <= ze; lz++) for (let lx = xs; lx <= xe; lx++) {
        const tx = lx + a * 16, tz = lz + b * 16;
        for (let y = 0; y < WH; y++) {
          const t = pi(tx, y, tz);
          if (n) { const i = idx(lx, y, lz); pad[t] = n.blocks[i]; lpad[t] = n.light[i]; } else { pad[t] = B.stone; lpad[t] = 0; }
        }
      }
    }
    const opaque = new MeshBuf(), cutout = new MeshBuf(), water = new MeshBuf();
    const tintCols = []; for (let i = 0; i < 256; i++) tintCols[i] = BIOMES[c.biomes[i]].grass;
    const blockTint = BLOCKS.map((d) => (d.tint && d.tint !== 'grass' ? hexToRgb(d.tint) : null));
    const WHITE = [255, 255, 255];
    const verts = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], uvs = [[0, 0], [0, 0], [0, 0], [0, 0]], lights = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    let maxY = 0; for (let i = 0; i < 256; i++) maxY = Math.max(maxY, c.heights ? c.heights[i] + 16 : WH - 1);
    maxY = Math.min(WH - 1, Math.max(maxY, 0));
    // altura máxima real com blocos
    let topAny = 0; for (let i = c.blocks.length - 1; i >= 0; i--) if (c.blocks[i]) { topAny = i >> 8; break; }
    for (let y = 0; y <= topAny; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const id = pad[pi(x, y, z)]; if (!id) continue;
      const d = BLOCKS[id];
      const tint = d.tint === 'grass' ? tintCols[x + z * 16] : blockTint[id] || WHITE;
      if (d.cross) {
        const L = lpad[pi(x, y, z)]; const sky = (L >> 4) / 15, bl = (L & 15) / 15;
        const uv = tuv(d.tex.side); const sway = (id === B.tallgrass || id === B.flower_red || id === B.flower_blue || id === B.flower_yellow || id === B.reeds) ? 1 : 0;
        const diag = [[[0.15, 0, 0.15], [0.85, 0, 0.85], [0.85, 1, 0.85], [0.15, 1, 0.15]], [[0.15, 0, 0.85], [0.85, 0, 0.15], [0.85, 1, 0.15], [0.15, 1, 0.85]]];
        for (const q of diag) {
          for (let k = 0; k < 4; k++) { verts[k] = [x + q[k][0], y + q[k][1], z + q[k][2]]; uvs[k] = [k === 0 || k === 3 ? uv[0] : uv[2], k < 2 ? uv[1] : uv[3]]; lights[k] = [sky, bl, 0.9, k >= 2 ? sway : 0]; }
          cutout.quad(verts, uvs, lights, tint, false);
        }
        continue;
      }
      const isWater = d.liquid; const buf = isWater ? (id === B.lava ? opaque : water) : d.cutout ? cutout : d.shape ? opaque : opaque;
      const sh = d.shape;
      for (let f = 0; f < 6; f++) {
        const F = FACES[f]; const nx = x + F.n[0], ny = y + F.n[1], nz = z + F.n[2];
        if (ny < 0) continue;
        const nid = ny >= WH ? 0 : pad[pi(nx, ny, nz)];
        // regras de visibilidade
        if (sh) {
          const atEdge = (f === 0 && sh[3] === 16) || (f === 1 && sh[0] === 0) || (f === 2 && sh[4] === 16) || (f === 3 && sh[1] === 0) || (f === 4 && sh[5] === 16) || (f === 5 && sh[2] === 0);
          if (atEdge && IS_OPAQUE[nid]) continue;
        } else if (isWater) {
          if (nid === id || IS_OPAQUE[nid]) continue;
          if (id === B.water && nid === B.ice) continue;
        } else if (d.cutout) {
          if (nid === id || IS_OPAQUE[nid]) continue;
        } else if (IS_OPAQUE[nid]) continue;
        const texName = d.tex[F.tex]; const uv = tuv(texName);
        const topLow = isWater && f !== 3 && (y + 1 >= WH || pad[pi(x, y + 1, z)] !== id);
        const smoothL = !sh && !isWater && !d.cutout;
        let flip = false;
        const nCellL = ny >= WH ? 0xf0 : lpad[pi(nx, ny, nz)];
        for (let k = 0; k < 4; k++) {
          const cp = F.c[k];
          let px = cp[0], py = cp[1], pz = cp[2];
          if (sh) { px = (px ? sh[3] : sh[0]) / 16; py = (py ? sh[4] : sh[1]) / 16; pz = (pz ? sh[5] : sh[2]) / 16; }
          if (topLow && py === 1) py = id === B.lava ? 0.9 : 0.875;
          verts[k] = [x + px, y + py, z + pz];
          const [u, v] = F.uv([px, py, pz]);
          uvs[k] = [uv[0] + (uv[2] - uv[0]) * u, uv[1] + (uv[3] - uv[1]) * v];
          if (smoothL) {
            // AO + luz suave: amostras nas 3 células adjacentes ao vértice
            const ax = F.n[0] ? 0 : cp[0] ? 1 : -1, ay = F.n[1] ? 0 : cp[1] ? 1 : -1, az = F.n[2] ? 0 : cp[2] ? 1 : -1;
            let s1x = nx, s1y = ny, s1z = nz, s2x = nx, s2y = ny, s2z = nz;
            if (F.n[0]) { s1y += ay; s2z += az; } else if (F.n[1]) { s1x += ax; s2z += az; } else { s1x += ax; s2y += ay; }
            const cx2 = nx + ax, cy2 = ny + ay, cz2 = nz + az;
            const g = (X, Y, Z) => (Y < 0 || Y >= WH ? 0 : pad[pi(X, Y, Z)]);
            const gl = (X, Y, Z) => (Y >= WH ? 0xf0 : Y < 0 ? 0 : lpad[pi(X, Y, Z)]);
            const o1 = IS_OPAQUE[g(s1x, s1y, s1z)], o2 = IS_OPAQUE[g(s2x, s2y, s2z)], o3 = IS_OPAQUE[g(cx2, cy2, cz2)];
            const ao = o1 && o2 ? 0 : 3 - (o1 + o2 + o3);
            let ss = nCellL >> 4, bb = nCellL & 15, cnt = 1;
            if (!o1) { const l = gl(s1x, s1y, s1z); ss += l >> 4; bb += l & 15; cnt++; }
            if (!o2) { const l = gl(s2x, s2y, s2z); ss += l >> 4; bb += l & 15; cnt++; }
            if (!o3 && !(o1 && o2)) { const l = gl(cx2, cy2, cz2); ss += l >> 4; bb += l & 15; cnt++; }
            lights[k] = [ss / cnt / 15, bb / cnt / 15, F.shade * AO_CURVE[ao], 0];
          } else {
            const L = sh && !(f === 2 && sh[4] === 16) ? lpad[pi(x, y, z)] | nCellL : nCellL;
            const lv = Math.max(nCellL, sh ? lpad[pi(x, y, z)] : 0);
            lights[k] = [(lv >> 4) / 15, (Math.max(nCellL & 15, sh ? lpad[pi(x, y, z)] & 15 : 0)) / 15, F.shade, 0];
            void L;
          }
        }
        if (smoothL) flip = lights[0][2] + lights[2][2] < lights[1][2] + lights[3][2];
        buf.quad(verts, uvs, lights, tint, flip);
      }
    }
    const mats = getMaterials();
    for (const [buf, mat, order] of [[opaque, mats.opaque, 0], [cutout, mats.cutout, 1], [water, mats.water, 2]]) {
      const g = buf.build(); if (!g) continue;
      const m = new THREE.Mesh(g, mat); m.position.set(c.cx * 16, 0, c.cz * 16); m.renderOrder = order; m.matrixAutoUpdate = false; m.updateMatrix();
      this.group.add(m); c.meshes.push(m);
    }
    c.dirty = false;
  }

  // ---------- mapa ----------
  buildMap(c) {
    const img = new ImageData(16, 16);
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) this.mapPixel(c, x, z, img);
    c.mapImg = img; this.explored.set(ck(c.cx, c.cz), { cx: c.cx, cz: c.cz, img });
  }
  mapPixel(c, x, z, img) {
    let y = WH - 1, id = 0;
    for (; y > 0; y--) { id = c.blocks[idx(x, y, z)]; if (id && !BLOCKS[id].cross) break; }
    const d = BLOCKS[id] || BLOCKS[1];
    let col = tileAverage(d.tex ? d.tex.top : 'stone').slice();
    if (d.tint === 'grass') { const t = BIOMES[c.biomes[x + z * 16]].grass; col = [t[0] * 0.8, t[1] * 0.8, t[2] * 0.8]; }
    else if (d.tint) { const t = hexToRgb(d.tint); col = [col[0] * t[0] / 255, col[1] * t[1] / 255, col[2] * t[2] / 255]; }
    if (id === B.water) col = [50, 90, 190];
    const k = 0.75 + (y - SEA) / 120 + (((x + z) & 1) ? 0.02 : 0);
    const i = (x + z * 16) * 4; img.data[i] = col[0] * k; img.data[i + 1] = col[1] * k; img.data[i + 2] = col[2] * k; img.data[i + 3] = 255;
  }
  updateMapColumn(c, x, z) { if (c.mapImg) { this.mapPixel(c, x, z, c.mapImg); Events.emit('mapChanged'); } }

  // ---------- raycast ----------
  raycast(origin, dir, maxDist, opts = {}) {
    let x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
    const sx = Math.sign(dir.x), sy = Math.sign(dir.y), sz = Math.sign(dir.z);
    const tdx = Math.abs(1 / dir.x), tdy = Math.abs(1 / dir.y), tdz = Math.abs(1 / dir.z);
    let tx = (sx > 0 ? x + 1 - origin.x : origin.x - x) * tdx, ty = (sy > 0 ? y + 1 - origin.y : origin.y - y) * tdy, tz = (sz > 0 ? z + 1 - origin.z : origin.z - z) * tdz;
    let t = 0, nx = 0, ny = 0, nz = 0;
    while (t <= maxDist) {
      const id = this.getBlock(x, y, z);
      if (id > 0) {
        const d = BLOCKS[id];
        const hit = opts.solidOnly ? IS_SOLID[id] || (d.cutout && !d.cross) : !d.liquid;
        if (hit) return { x, y, z, id, nx, ny, nz, t };
      }
      if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; nx = -sx; ny = 0; nz = 0; }
      else if (ty < tz) { y += sy; t = ty; ty += tdy; nx = 0; ny = -sy; nz = 0; }
      else { z += sz; t = tz; tz += tdz; nx = 0; ny = 0; nz = -sz; }
    }
    return null;
  }
}
export { GENERATED, LIT, ck, BI };
