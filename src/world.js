// Motor voxel: armazenamento de chunks (TypedArrays), pipeline geração -> luz -> malha com Web Workers,
// secções verticais com greedy meshing e frustum culling, atualização apenas das secções modificadas,
// shaders do terreno (atlas com repetição de tiles) e libertação explícita de recursos da GPU.
import * as THREE from '../vendor/three.module.min.js';
import { BLOCKS, B, IS_SOLID, atlasCanvas, tileAverage, ATLAS } from './blocks.js';
import { WorldGen, BIOMES, BI } from './worldgen.js';
import { CB, CH, CM, WH, SEA, SEC, NSEC, idx } from './engine/config.js';
import { LightEngine } from './engine/lightcore.js';
import { meshSections, buildPad, BUCKETS } from './engine/mesher.js';
import { WorkerPool } from './engine/workerpool.js';
import { G, Events } from './game.js';
import { hexToRgb } from './util.js';

export { CH, WH, SEA };
// estados: 0 = à espera da geração (worker), GENERATED = blocos + luz local, LIT = luz fundida com os vizinhos
const GENERATED = 1, LIT = 2;
const ck = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768);
const ALL_SECTIONS = (1 << NSEC) - 1;

export class Chunk {
  constructor(cx, cz) {
    this.cx = cx; this.cz = cz;
    this.blocks = null; this.light = null; this.biomes = null; // Uint8Array(CH*CH*WH) / idem (céu<<4 | bloco) / Uint8Array(CH*CH)
    this.markers = []; this.state = 0; this.mapImg = null;
    this.dirty = 0; this.urgent = 0; // máscaras de bits por secção a refazer (urgent = refazer já, no thread principal)
    this.sections = Array.from({ length: NSEC }, () => ({ meshes: [null, null, null], ver: 0, applied: 0 }));
    this.inflight = 0; this.meshedOnce = false; this.inRange = true; this.disposed = false;
  }
}

// ---------- shader do terreno ----------
const VERT = `
attribute vec4 lightData; attribute vec4 tint;
varying vec2 vUv; varying vec4 vL; varying vec3 vTint; varying float vFog; varying vec3 vWorld; varying float vTile;
uniform float uTime;
void main(){
  // posição e uv chegam como inteiros em 1/16 de bloco (Uint16) -> formato compacto
  vUv = uv * 0.0625; vL = lightData; vTint = tint.rgb; vTile = floor(tint.a * 255.0 + 0.5);
  vec3 p = position * 0.0625;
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
uniform vec3 uDynPos; uniform float uDynRadius; uniform float uNight; uniform float uTime; uniform float uUnder; uniform vec2 uAtlasDim;
varying vec2 vUv; varying vec4 vL; varying vec3 vTint; varying float vFog; varying vec3 vWorld; varying float vTile;
float curve(float l){ return pow(0.82, (1.0-l)*15.0); }
void main(){
  // greedy meshing: o quad cobre vários blocos, o tile repete-se com fract() dentro da sua célula do atlas
  vec2 tf = clamp(fract(vUv), 0.5/16.0, 15.5/16.0);
  float tcol = mod(vTile, uAtlasDim.x), trow = floor(vTile / uAtlasDim.x);
  vec4 c = texture2D(uAtlas, vec2((tcol + tf.x) / uAtlasDim.x, 1.0 - (trow + 1.0 - tf.y) / uAtlasDim.y));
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
  uAtlasDim: { value: new THREE.Vector2(ATLAS.cols, ATLAS.rows) },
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
// liberta materiais e textura do atlas (GPU)
export function disposeMaterials() {
  if (!materials) return;
  materials.opaque.dispose(); materials.cutout.dispose(); materials.water.dispose(); materials.atlas.dispose();
  materials = null; terrainUniforms.uAtlas.value = null;
}

// nº de workers: deixa um núcleo livre para o jogo; em telemóveis no máximo 2 (bateria/temperatura)
function workerCount() {
  try { const q = new URLSearchParams(location.search).get('workers'); if (q !== null) return Math.max(0, Math.min(8, +q | 0)); } catch { /* */ }
  if (typeof Worker === 'undefined') return 0;
  const hc = navigator.hardwareConcurrency || 4;
  return Math.max(1, Math.min(G.mobile ? 2 : 4, hc - 1));
}

// BufferGeometry a partir do resultado do mesher (arrays transferidos do worker, sem cópia)
function makeGeometry(r) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(r.pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(r.uv, 2));
  g.setAttribute('lightData', new THREE.BufferAttribute(r.light, 4, true));
  g.setAttribute('tint', new THREE.BufferAttribute(r.tint, 4, true));
  g.setIndex(new THREE.BufferAttribute(r.index, 1));
  // limites reais (em blocos) -> frustum culling justo por secção. As posições estão em 1/16, por isso
  // o three.js não pode calculá-los sozinho.
  const min = new THREE.Vector3(...r.min), max = new THREE.Vector3(...r.max);
  g.boundingBox = new THREE.Box3(min, max);
  g.boundingSphere = new THREE.Sphere(min.clone().add(max).multiplyScalar(0.5), min.distanceTo(max) / 2 + 0.25);
  return g;
}


// ---------- mundo ----------
export class World {
  constructor(seed, saveData) {
    this.seed = seed; this.gen = new WorldGen(seed);
    this.chunks = new Map();
    this.diffs = new Map(); // chave chunk -> Map(índice local -> id)
    this.chests = new Map(); // "x,y,z" -> slots
    this.loot = new Map(); // "x,y,z" -> tier
    this.explored = new Map(); // mapa: chave -> { cx, cz, img, size }
    this.group = new THREE.Group();
    getMaterials();
    this.offsets = []; this.lastR = -1;
    this.results = []; // resultados dos workers à espera de serem aplicados (com orçamento por frame)
    this.urgentSet = new Set();
    this.lastK = null; this.lastC = null;
    this.lighting = new LightEngine({ chunkAt: (x, z) => this.litChunkAt(x, z), markLight: (c, x, y, z) => this.markCell(c, x, y, z, false) });
    this.pool = new WorkerPool(seed, workerCount());
    this.stats = { genJobs: 0, meshJobs: 0, syncMeshes: 0, sectionMeshes: 0, quads: 0, lightCells: 0, lastEditMs: 0 };
    if (saveData) {
      // os saves guardam o tamanho de chunk usado; se mudou, as edições são convertidas para o novo formato
      const ob = saveData.chunkBits || 4;
      for (const [k, arr] of Object.entries(saveData.diffs || {})) {
        if (ob === CB) { const m = new Map(); for (let i = 0; i < arr.length; i += 2) m.set(arr[i], arr[i + 1]); this.diffs.set(+k, m); continue; }
        const ocx = Math.floor(+k / 65536) - 32768, ocz = (+k % 65536) - 32768, om = (1 << ob) - 1;
        for (let i = 0; i < arr.length; i += 2) {
          const li = arr[i]; const x = ocx * (1 << ob) + (li & om), z = ocz * (1 << ob) + ((li >> ob) & om), y = li >> (ob * 2);
          const nk = ck(x >> CB, z >> CB); let m = this.diffs.get(nk); if (!m) { m = new Map(); this.diffs.set(nk, m); }
          m.set(idx(x & CM, y, z & CM), arr[i + 1]);
        }
      }
      for (const [k, v] of Object.entries(saveData.chests || {})) this.chests.set(k, v);
      for (const k of saveData.lootTaken || []) this.loot.set(k, -1);
    }
  }
  serialize() {
    const diffs = {}; for (const [k, m] of this.diffs) { const a = []; for (const [i, id] of m) a.push(i, id); diffs[k] = a; }
    const chests = {}; for (const [k, v] of this.chests) chests[k] = v;
    const lootTaken = []; for (const [k, v] of this.loot) if (v === -1) lootTaken.push(k);
    return { chunkBits: CB, diffs, chests, lootTaken };
  }
  getChunk(cx, cz) { return this.chunks.get(ck(cx, cz)); }
  chunkAtBlock(x, z) {
    const k = ck(x >> CB, z >> CB); if (k === this.lastK) return this.lastC;
    this.lastK = k; this.lastC = this.chunks.get(k); return this.lastC;
  }
  litChunkAt(x, z) { const c = this.chunkAtBlock(x, z); return c && c.state >= LIT ? c : null; }
  getBlock(x, y, z) {
    if (y < 0) return B.bedrock; if (y >= WH) return 0;
    const c = this.chunkAtBlock(x, z); if (!c || !c.state) return -1;
    return c.blocks[idx(x & CM, y, z & CM)];
  }
  getLight(x, y, z) {
    if (y >= WH) return { sky: 15, block: 0 }; if (y < 0) return { sky: 0, block: 0 };
    const c = this.chunkAtBlock(x, z); if (!c || c.state < GENERATED) return { sky: 15, block: 0 };
    const v = c.light[idx(x & CM, y, z & CM)]; return { sky: v >> 4, block: v & 15 };
  }
  biomeAt(x, z) { const c = this.chunkAtBlock(x, z); if (!c || !c.state) return this.gen.surface(x, z).biome; return c.biomes[(x & CM) + (z & CM) * CH]; }
  isSolid(x, y, z) { const b = this.getBlock(x, y, z); return b === -1 ? true : IS_SOLID[b] === 1; }
  isPlayerPlaced(x, y, z) { const m = this.diffs.get(ck(x >> CB, z >> CB)); const i = idx(x & CM, y, z & CM); return !!(m && m.has(i) && m.get(i) !== 0); }
  topY(x, z) { for (let y = WH - 1; y > 0; y--) { const b = this.getBlock(x, y, z); if (b > 0 && IS_SOLID[b]) return y; } return 0; }

  // Marca para remesh a secção da célula e as vizinhas que a amostram (faces, AO e luz suave usam ±1 bloco).
  markCell(c, x, y, z, urgent) {
    const ly = y & (SEC - 1), s = y >> 4;
    let bits = 1 << s; if (ly === 0 && s > 0) bits |= 1 << (s - 1); if (ly === SEC - 1 && s < NSEC - 1) bits |= 1 << (s + 1);
    c.dirty |= bits; if (urgent) { c.urgent |= bits; this.urgentSet.add(c); }
    const lx = x & CM, lz = z & CM;
    if (lx !== 0 && lx !== CM && lz !== 0 && lz !== CM) return;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if ((dx || dz) === 0) continue;
      const nx = x + dx, nz = z + dz; if ((nx >> CB) === c.cx && (nz >> CB) === c.cz) continue;
      const n = this.chunks.get(ck(nx >> CB, nz >> CB)); if (!n || n.state < GENERATED) continue;
      n.dirty |= bits; if (urgent) { n.urgent |= bits; this.urgentSet.add(n); }
    }
  }

  setBlock(x, y, z, id, record = true) {
    if (y < 1 || y >= WH) return false;
    const cx = x >> CB, cz = z >> CB; const c = this.chunks.get(ck(cx, cz)); if (!c || c.state < LIT) return false;
    const i = idx(x & CM, y, z & CM); const old = c.blocks[i]; if (old === id) return false;
    const t0 = performance.now();
    c.blocks[i] = id;
    if (record) { let m = this.diffs.get(ck(cx, cz)); if (!m) { m = new Map(); this.diffs.set(ck(cx, cz), m); } m.set(i, id); }
    if (old === B.chest && id !== B.chest) { const key = `${x},${y},${z}`; const inv = this.chests.get(key); if (inv) { Events.emit('chestBroken', x, y, z, inv); this.chests.delete(key); } }
    // geometria: só as secções tocadas, refeitas já (sem esperar pelo worker) para resposta imediata
    this.markCell(c, x, y, z, true);
    // luz: atualização incremental (remove + repropaga); secções afetadas vão para os workers
    this.stats.lightCells = this.lighting.update(x, y, z);
    this.flushUrgent();
    this.updateMapColumn(c, x & CM, z & CM);
    this.stats.lastEditMs = performance.now() - t0;
    return true;
  }
  flushUrgent() {
    for (const c of this.urgentSet) {
      if (!c.disposed && c.urgent && c.state >= LIT && this.neighborsReady(c, LIT)) this.meshSync(c, c.urgent);
      c.urgent = 0;
    }
    this.urgentSet.clear();
  }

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
  // R = distância de renderização em chunks de 16 (a definição do jogador); convertida para o tamanho atual
  chunkRadius() { return Math.max(1, Math.ceil((G.settings.renderDist * 16) / CH)); }
  update(px, pz, budgetMs = 8) {
    const R = this.chunkRadius(); if (R !== this.lastR) this.computeOffsets(R);
    const pcx = Math.floor(px / CH), pcz = Math.floor(pz / CH); const t0 = performance.now();
    const over = () => performance.now() - t0 > budgetMs;
    let work = this.applyResults(t0, budgetMs);
    const genR2 = (R + 2) * (R + 2), litR2 = (R + 1) * (R + 1) + 1, meshR2 = (R + 0.5) * (R + 0.5);
    // 1) pedidos de geração (mais próximos primeiro), limitados pela capacidade do pool
    for (const [ox, oz, d2] of this.offsets) {
      if (d2 > genR2 || this.pool.capacity() <= 0 || over()) break;
      const cx = pcx + ox, cz = pcz + oz; const k = ck(cx, cz);
      if (!this.chunks.has(k)) { const c = new Chunk(cx, cz); this.chunks.set(k, c); this.requestGen(c); work++; }
    }
    // 2) fusão da luz com os vizinhos (thread principal, barato: só as bordas)
    for (const [ox, oz, d2] of this.offsets) {
      if (d2 > litR2 || over()) break;
      const c = this.chunks.get(ck(pcx + ox, pcz + oz));
      if (c && c.state === GENERATED && this.neighborsReady(c, GENERATED)) {
        c.state = LIT; this.lastK = null; this.lighting.mergeBorders(c); c.dirty = ALL_SECTIONS; work++;
      }
    }
    // 3) meshing das secções sujas dentro do raio (workers)
    for (const [ox, oz, d2] of this.offsets) {
      if (d2 > meshR2 || over()) break;
      const c = this.chunks.get(ck(pcx + ox, pcz + oz));
      if (c && c.state === LIT && c.dirty && this.neighborsReady(c, LIT)) {
        if (this.pool.threaded && this.pool.capacity() <= 0) break;
        this.requestMesh(c); work++;
      }
    }
    // 4) descarrega chunks distantes e liberta a GPU
    const unR = R + 4;
    for (const [k, c] of this.chunks) {
      const dx = c.cx - pcx, dz = c.cz - pcz;
      if (Math.abs(dx) > unR || Math.abs(dz) > unR) { this.disposeChunk(c); this.chunks.delete(k); this.lastK = null; }
      else {
        const inR = dx * dx + dz * dz <= (R + 1.5) ** 2;
        if (!inR && c.inRange) { this.disposeMeshes(c); if (c.state >= LIT) c.dirty = ALL_SECTIONS; c.meshedOnce = false; }
        c.inRange = inR;
      }
    }
    return work;
  }
  requestGen(c) {
    const m = this.diffs.get(ck(c.cx, c.cz)); let diffs = null;
    if (m && m.size) { diffs = new Int32Array(m.size * 2); let j = 0; for (const [i, id] of m) { diffs[j++] = i; diffs[j++] = id; } }
    this.stats.genJobs++;
    this.pool.submit('gen', { cx: c.cx, cz: c.cz, diffs }, diffs ? [diffs.buffer] : [], (r) => this.results.push({ kind: 'gen', c, r }));
  }
  requestMesh(c) {
    const sections = []; for (let s = 0; s < NSEC; s++) if (c.dirty & (1 << s)) { sections.push(s); c.sections[s].ver++; }
    c.dirty = 0;
    const vers = sections.map((s) => c.sections[s].ver);
    const pad = buildPad((a, b) => this.chunks.get(ck(c.cx + a, c.cz + b)), sections);
    const biomes = c.biomes.slice();
    c.inflight++; this.stats.meshJobs++;
    this.pool.submit('mesh', { ...pad, biomes, sections }, [pad.blocks.buffer, pad.light.buffer, biomes.buffer], (r) => this.results.push({ kind: 'mesh', c, r, sections, vers }));
  }
  // remesh imediato no thread principal (edições do jogador: secções pequenas, latência zero)
  meshSync(c, mask) {
    const sections = []; for (let s = 0; s < NSEC; s++) if (mask & (1 << s)) { sections.push(s); c.sections[s].ver++; }
    c.dirty &= ~mask;
    const pad = buildPad((a, b) => this.chunks.get(ck(c.cx + a, c.cz + b)), sections);
    const out = meshSections({ ...pad, biomes: c.biomes, sections });
    this.stats.syncMeshes++;
    this.applyMesh(c, out, sections.map((s) => c.sections[s].ver));
  }
  applyResults(t0, budgetMs) {
    let n = 0;
    while (this.results.length && (n === 0 || performance.now() - t0 < budgetMs * 0.6)) {
      const j = this.results.shift(); n++;
      const c = j.c; if (c.disposed) continue;
      if (j.kind === 'gen') {
        if (!j.r) { this.chunks.delete(ck(c.cx, c.cz)); c.disposed = true; this.lastK = null; continue; } // é pedido de novo
        this.onGenerated(c, j.r);
      } else {
        c.inflight--;
        if (!j.r) { for (const s of j.sections) c.dirty |= 1 << s; continue; }
        if (c.state < LIT) continue;
        this.applyMesh(c, j.r, j.vers);
      }
    }
    return n;
  }
  onGenerated(c, r) {
    c.blocks = r.blocks; c.light = r.light; c.biomes = r.biomes; c.heights = r.heights; c.markers = r.markers;
    for (const mk of c.markers) if (mk.type === 'loot') { const key = `${mk.x},${mk.y},${mk.z}`; if (!this.loot.has(key)) this.loot.set(key, mk.tier); }
    c.state = GENERATED; this.lastK = null;
    this.buildMap(c);
    Events.emit('chunkGenerated', c);
  }
  applyMesh(c, out, vers) {
    const mats = getMaterials(); const mlist = [mats.opaque, mats.cutout, mats.water];
    out.forEach((so, k) => {
      const sec = c.sections[so.s]; const ver = vers[k];
      if (ver <= sec.applied) return; // resultado antigo (já há um mais recente aplicado)
      sec.applied = ver;
      if (!c.inRange) return;
      so.buckets.forEach((geo, b) => {
        const old = sec.meshes[b];
        if (!geo) { if (old) { this.group.remove(old); old.geometry.dispose(); this.stats.quads -= old.userData.quads; sec.meshes[b] = null; this.stats.sectionMeshes--; } return; }
        const g = makeGeometry(geo); this.stats.quads += geo.quads;
        if (old) { this.stats.quads -= old.userData.quads; old.geometry.dispose(); old.geometry = g; old.userData.quads = geo.quads; return; }
        const m = new THREE.Mesh(g, mlist[b]);
        m.position.set(c.cx * CH, so.s * SEC, c.cz * CH); m.renderOrder = b; m.matrixAutoUpdate = false; m.updateMatrix();
        m.userData.quads = geo.quads;
        this.group.add(m); sec.meshes[b] = m; this.stats.sectionMeshes++;
      });
    });
    if (!c.dirty && !c.inflight) c.meshedOnce = true;
  }
  // pronto para jogar: chunk do jogador e vizinhos com malha
  ready(px, pz) {
    const cx = Math.floor(px / CH), cz = Math.floor(pz / CH);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const c = this.chunks.get(ck(cx + a, cz + b)); if (!c || !c.meshedOnce) return false; }
    return true;
  }
  progress() {
    const R = this.chunkRadius(); let n = 0, t = 0;
    for (const c of this.chunks.values()) { t++; if (c.meshedOnce) n++; }
    return Math.min(1, n / Math.max(1, Math.PI * R * R));
  }
  disposeMeshes(c) {
    for (const sec of c.sections) for (let b = 0; b < 3; b++) {
      const m = sec.meshes[b]; if (!m) continue;
      this.group.remove(m); m.geometry.dispose(); this.stats.quads -= m.userData.quads; this.stats.sectionMeshes--; sec.meshes[b] = null;
    }
  }
  disposeChunk(c) { this.disposeMeshes(c); c.disposed = true; c.blocks = c.light = null; }
  // liberta tudo: malhas, materiais, atlas e workers
  dispose() {
    for (const c of this.chunks.values()) this.disposeChunk(c);
    this.chunks.clear(); this.results = [];
    this.pool.dispose();
    if (this.group.parent) this.group.parent.remove(this.group);
    disposeMaterials();
  }
  // diagnóstico (F3)
  debugInfo() {
    let lit = 0, pend = 0; for (const c of this.chunks.values()) { if (c.state >= LIT) lit++; else if (!c.state) pend++; }
    return `chunk ${CH}  workers ${this.pool.workers.length}${this.pool.threaded ? '' : ' (síncrono)'}  chunks ${this.chunks.size} (${lit} acesos, ${pend} a gerar)  secções ${this.stats.sectionMeshes}  quads ${this.stats.quads}  edição ${this.stats.lastEditMs.toFixed(1)}ms/${this.stats.lightCells} luz`;
  }

  // ---------- mapa ----------
  buildMap(c) {
    const img = typeof ImageData !== 'undefined' ? new ImageData(CH, CH) : { width: CH, height: CH, data: new Uint8ClampedArray(CH * CH * 4) };
    for (let z = 0; z < CH; z++) for (let x = 0; x < CH; x++) this.mapPixel(c, x, z, img);
    c.mapImg = img; this.explored.set(ck(c.cx, c.cz), { cx: c.cx, cz: c.cz, img, size: CH });
  }
  mapPixel(c, x, z, img) {
    let y = WH - 1, id = 0;
    for (; y > 0; y--) { id = c.blocks[idx(x, y, z)]; if (id && !BLOCKS[id].cross) break; }
    const d = BLOCKS[id] || BLOCKS[1];
    let col = tileAverage(d.tex ? d.tex.top : 'stone').slice();
    if (d.tint === 'grass') { const t = BIOMES[c.biomes[x + z * CH]].grass; col = [t[0] * 0.8, t[1] * 0.8, t[2] * 0.8]; }
    else if (d.tint) { const t = hexToRgb(d.tint); col = [col[0] * t[0] / 255, col[1] * t[1] / 255, col[2] * t[2] / 255]; }
    if (id === B.water) col = [50, 90, 190];
    const k = 0.75 + (y - SEA) / 120 + (((x + z) & 1) ? 0.02 : 0);
    const i = (x + z * CH) * 4; img.data[i] = col[0] * k; img.data[i + 1] = col[1] * k; img.data[i + 2] = col[2] * k; img.data[i + 3] = 255;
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
