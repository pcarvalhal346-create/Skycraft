// Modelos: itens em voxel extrudado, cubos de bloco e criaturas articuladas feitas de caixas.
import * as THREE from '../vendor/three.module.min.js';
import { BLOCKS, tileUV, tintRGB } from './blocks.js';
import { ITEMS, itemPixels } from './items.js';
import { getMaterials } from './world.js';
import { mulberry32, hexToRgb } from './util.js';

const geoCache = {};
// Extrusão de sprite 16x16 em voxels (como itens segurados no original)
export function spriteGeometry(pix, depth = 1) {
  const pos = [], col = [], ind = []; const s = 1 / 16; let n = 0;
  const op = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && pix[(y * 16 + x) * 4 + 3] > 100;
  const quad = (a, b, c, d, r, g, bl, sh) => { pos.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) col.push(r * sh, g * sh, bl * sh); ind.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4; };
  const dz = depth * s / 2;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (!op(x, y)) continue;
    const i = (y * 16 + x) * 4; const r = pix[i] / 255, g = pix[i + 1] / 255, b = pix[i + 2] / 255;
    const x0 = x * s - 0.5, x1 = x0 + s, y1 = 0.5 - y * s, y0 = y1 - s;
    quad([x0, y0, dz], [x1, y0, dz], [x1, y1, dz], [x0, y1, dz], r, g, b, 1);
    quad([x1, y0, -dz], [x0, y0, -dz], [x0, y1, -dz], [x1, y1, -dz], r, g, b, 0.7);
    if (!op(x + 1, y)) quad([x1, y0, dz], [x1, y0, -dz], [x1, y1, -dz], [x1, y1, dz], r, g, b, 0.8);
    if (!op(x - 1, y)) quad([x0, y0, -dz], [x0, y0, dz], [x0, y1, dz], [x0, y1, -dz], r, g, b, 0.8);
    if (!op(x, y - 1)) quad([x0, y1, dz], [x1, y1, dz], [x1, y1, -dz], [x0, y1, -dz], r, g, b, 0.95);
    if (!op(x, y + 1)) quad([x0, y0, -dz], [x1, y0, -dz], [x1, y0, dz], [x0, y0, dz], r, g, b, 0.6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(ind); g.computeBoundingSphere();
  return g;
}
export function blockGeometry(blockId) {
  const d = BLOCKS[blockId]; const pos = [], uv = [], col = [], ind = []; let n = 0;
  const tint = tintRGB(d);
  const faces = [
    [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5], 'side', 0.62],
    [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5], 'side', 0.62],
    [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5], 'top', 1],
    [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5], 'bottom', 0.5],
    [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5], 'side', 0.8],
    [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5], 'side', 0.8],
  ];
  for (const [a, b, c, e, t, sh] of faces) {
    const u = tileUV(d.tex[t]); pos.push(...a, ...b, ...c, ...e);
    uv.push(u[0], u[1], u[2], u[1], u[2], u[3], u[0], u[3]);
    const tt = tint && (t === 'top' || d.key !== 'grass') ? tint.map((v) => v / 255) : [1, 1, 1];
    for (let i = 0; i < 4; i++) col.push(tt[0] * sh, tt[1] * sh, tt[2] * sh);
    ind.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(ind); g.computeBoundingSphere();
  return g;
}
let blockMat = null;
export function newItemMaterial(isBlock) {
  if (isBlock) return new THREE.MeshBasicMaterial({ map: getMaterials().atlas, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide });
  return new THREE.MeshBasicMaterial({ vertexColors: true });
}
// Mesh de item (bloco = cubo, demais = sprite extrudado)
export function itemMesh(id) {
  const d = ITEMS[id];
  const isCube = d.type === 'block' && !BLOCKS[d.block].cross;
  const k = id;
  if (!geoCache[k]) geoCache[k] = isCube ? blockGeometry(d.block) : spriteGeometry(itemPixels(id));
  const m = new THREE.Mesh(geoCache[k], newItemMaterial(isCube));
  m.userData.isCube = isCube;
  return m;
}

// ---------- texturas de criaturas ----------
const texCache = {};
function skinTex(hex, face, seed = 1) {
  const key = hex + '|' + (face ? JSON.stringify(face) : '') + seed;
  if (texCache[key]) return texCache[key];
  const c = document.createElement('canvas'); c.width = c.height = 8; const ctx = c.getContext('2d');
  const [r, g, b] = hexToRgb(hex); const rng = mulberry32(seed + r * 7 + g * 13);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const k = 0.85 + rng() * 0.25; ctx.fillStyle = `rgb(${r * k | 0},${g * k | 0},${b * k | 0})`; ctx.fillRect(x, y, 1, 1); }
  if (face) {
    ctx.fillStyle = face.eyes || '#111'; ctx.fillRect(1, 3, 2, 1); ctx.fillRect(5, 3, 2, 1);
    if (face.glow) { ctx.fillStyle = face.glow; ctx.fillRect(1, 3, 1, 1); ctx.fillRect(6, 3, 1, 1); }
    if (face.beard) { ctx.fillStyle = face.beard; ctx.fillRect(1, 5, 6, 3); ctx.fillRect(0, 4, 1, 3); ctx.fillRect(7, 4, 1, 3); }
    if (face.mouth) { ctx.fillStyle = face.mouth; ctx.fillRect(2, 6, 4, 1); }
    if (face.tusks) { ctx.fillStyle = '#efe8d0'; ctx.fillRect(1, 6, 1, 2); ctx.fillRect(6, 6, 1, 2); }
    if (face.hair) { ctx.fillStyle = face.hair; ctx.fillRect(0, 0, 8, 2); }
    if (face.helm) { ctx.fillStyle = face.helm; ctx.fillRect(0, 0, 8, 2); ctx.fillRect(3, 2, 2, 3); }
  }
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.NoColorSpace;
  texCache[key] = t; return t;
}

class ModelBuilder {
  constructor() { this.root = new THREE.Group(); this.mats = []; this.parts = {}; }
  mat(hex, face, opts = {}) { const m = new THREE.MeshBasicMaterial(Object.assign({ map: skinTex(hex, face) }, opts)); this.mats.push(m); return m; }
  box(w, h, d, hex, opts = {}) {
    const g = new THREE.BoxGeometry(w, h, d);
    let material;
    if (opts.face) { const side = this.mat(hex, null, opts.mo); const front = this.mat(hex, opts.face, opts.mo); material = [side, side, side, side, front, side]; }
    else material = this.mat(hex, null, opts.mo);
    const mesh = new THREE.Mesh(g, material); return mesh;
  }
  // parte com pivô: a caixa pende abaixo do pivô (membros)
  limb(name, parent, px, py, pz, w, h, d, hex, opts = {}) {
    const piv = new THREE.Group(); piv.position.set(px, py, pz); parent.add(piv);
    const b = this.box(w, h, d, hex, opts); b.position.y = opts.up ? h / 2 : -h / 2; if (opts.oz) b.position.z = opts.oz; piv.add(b);
    if (name) this.parts[name] = piv; return piv;
  }
}

export function buildMob(kind, def) {
  const M = new ModelBuilder(); const R = M.root; const P = M.parts;
  const ghost = def.ghost ? { transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false } : undefined;
  const humanoid = (o) => {
    const sk = o.skin, top = o.top, legs = o.legs;
    const s = o.scale || 1; const g = new THREE.Group(); g.scale.setScalar(s); R.add(g);
    M.limb('legL', g, -0.125, 0.75, 0, 0.24, 0.75, 0.24, legs);
    M.limb('legR', g, 0.125, 0.75, 0, 0.24, 0.75, 0.24, legs);
    const body = M.box(0.5, 0.75, o.thin ? 0.2 : 0.26, top); body.position.y = 1.125; g.add(body);
    const armW = o.thin ? 0.16 : o.bigArms ? 0.3 : 0.24, armL = o.longArms ? 1.0 : 0.75;
    M.limb('armL', g, -0.25 - armW / 2, 1.45, 0, armW, armL, armW, o.arms || top);
    M.limb('armR', g, 0.25 + armW / 2, 1.45, 0, armW, armL, armW, o.arms || top);
    const head = M.limb('head', g, 0, 1.5, 0, 0.5, 0.5, 0.5, sk, { up: true, face: o.face });
    if (o.horns) { for (const sx of [-1, 1]) { const h = M.box(0.08, 0.25, 0.08, '#e8dcc0'); h.position.set(sx * 0.3, 0.45, 0); h.rotation.z = -sx * 0.5; head.add(h); } }
    if (o.crown) { const c = M.box(0.54, 0.12, 0.54, '#c8a030'); c.position.y = 0.52; head.add(c); }
    if (o.hood) { const c = M.box(0.56, 0.3, 0.56, o.hood); c.position.y = 0.4; head.add(c); }
    P.body = g;
    return g;
  };
  switch (def.model) {
    case 'human': humanoid(def.look); break;
    case 'troll': humanoid({ skin: def.look.skin, top: def.look.skin, legs: def.look.legs, arms: def.look.skin, longArms: true, bigArms: true, scale: def.look.scale, face: { eyes: '#ffb000', tusks: true, mouth: '#3a2020' }, crown: def.look.crown }); break;
    case 'quad': {
      const c = def.look.color; const g = new THREE.Group(); R.add(g); P.body = g;
      const body = M.box(0.42, 0.42, 0.95, c); body.position.y = 0.62; g.add(body);
      const head = M.limb('head', g, 0, 0.72, 0.5, 0.36, 0.34, 0.34, c, { up: true, face: { eyes: def.look.eyes || '#111', glow: def.look.glow }, oz: 0.12 });
      const sn = M.box(0.18, 0.14, 0.2, def.look.snout || c); sn.position.set(0, 0.1, 0.36); head.add(sn);
      for (const sx of [-1, 1]) { const ear = M.box(0.08, 0.12, 0.06, c); ear.position.set(sx * 0.12, 0.38, 0.05); head.add(ear); }
      M.limb('legFL', g, -0.13, 0.42, 0.33, 0.13, 0.42, 0.13, c); M.limb('legFR', g, 0.13, 0.42, 0.33, 0.13, 0.42, 0.13, c);
      M.limb('legBL', g, -0.13, 0.42, -0.33, 0.13, 0.42, 0.13, c); M.limb('legBR', g, 0.13, 0.42, -0.33, 0.13, 0.42, 0.13, c);
      const tail = M.limb('tail', g, 0, 0.75, -0.48, 0.1, 0.45, 0.1, c); tail.rotation.x = 0.9;
      if (ghost) M.mats.forEach((m) => Object.assign(m, ghost));
      break;
    }
    case 'elk': {
      const c = def.look.color; const g = new THREE.Group(); R.add(g); P.body = g;
      const body = M.box(0.6, 0.6, 1.25, c); body.position.y = 1.15; g.add(body);
      const neck = M.limb('head', g, 0, 1.3, 0.55, 0.28, 0.6, 0.28, c, { up: true }); neck.rotation.x = 0.5;
      const head = M.box(0.3, 0.3, 0.5, c, { face: { eyes: '#111' } }); head.position.set(0, 0.62, 0.12); neck.add(head);
      for (const sx of [-1, 1]) { const a1 = M.box(0.06, 0.45, 0.06, '#d8c8a0'); a1.position.set(sx * 0.18, 0.95, 0); a1.rotation.z = -sx * 0.6; neck.add(a1); const a2 = M.box(0.05, 0.25, 0.05, '#d8c8a0'); a2.position.set(sx * 0.38, 1.12, 0.06); a2.rotation.z = sx * 0.4; neck.add(a2); }
      for (const [n, x, z] of [['legFL', -0.2, 0.45], ['legFR', 0.2, 0.45], ['legBL', -0.2, -0.45], ['legBR', 0.2, -0.45]]) M.limb(n, g, x, 0.85, z, 0.14, 0.85, 0.14, def.look.legs);
      const tail = M.limb('tail', g, 0, 1.35, -0.62, 0.12, 0.2, 0.08, '#efe8d8'); tail.rotation.x = 0.4;
      break;
    }
    case 'spider': {
      const c = def.look.color; const g = new THREE.Group(); R.add(g); P.body = g;
      const ab = M.box(0.8, 0.6, 0.85, c); ab.position.set(0, 0.55, -0.45); g.add(ab);
      const th = M.limb('head', g, 0, 0.45, 0.2, 0.5, 0.4, 0.5, c, { up: true, face: { eyes: '#ff2020', glow: '#ff8080' } });
      for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) {
        const leg = M.limb('leg' + i + (sx > 0 ? 'R' : 'L'), g, sx * 0.25, 0.62, 0.35 - i * 0.18, 0.08, 0.75, 0.08, c);
        leg.rotation.z = sx * 1.1; leg.rotation.y = (i - 1.5) * 0.25 * sx;
      }
      void th; break;
    }
    case 'dragon': {
      const c = def.look.color, bone = '#d8c8a0'; const g = new THREE.Group(); g.scale.setScalar(def.look.scale || 1.6); R.add(g); P.body = g;
      const body = M.box(1.4, 1.1, 3.0, c); body.position.set(0, 0, 0); g.add(body);
      for (let i = 0; i < 6; i++) { const sp = M.box(0.12, 0.35, 0.25, bone); sp.position.set(0, 0.7, 1.2 - i * 0.5); g.add(sp); }
      const neck = M.limb('head', g, 0, 0.2, 1.4, 0.6, 0.6, 1.4, c, {}); neck.children[0].position.set(0, 0.2, 0.6);
      const head = M.box(0.8, 0.6, 1.2, c, { face: { eyes: '#ffcc00', glow: '#ffffff' } }); head.position.set(0, 0.35, 1.6); neck.add(head);
      const jaw = M.box(0.7, 0.2, 1.0, '#5a3a3a'); jaw.position.set(0, 0.0, 1.55); neck.add(jaw); P.jaw = jaw;
      for (const sx of [-1, 1]) { const h = M.box(0.12, 0.5, 0.12, bone); h.position.set(sx * 0.3, 0.75, 1.2); h.rotation.x = -0.7; neck.add(h); }
      let prev = g; let z = -1.5;
      for (let i = 0; i < 4; i++) { const s = 1 - i * 0.2; const seg = M.limb('tail' + i, prev, 0, 0, z, 0.6 * s, 0.5 * s, 1.1, c); seg.children[0].position.set(0, 0, -0.55); prev = seg; z = -1.1; }
      for (const sx of [-1, 1]) {
        const w = M.limb(sx < 0 ? 'wingL' : 'wingR', g, sx * 0.7, 0.4, 0.4, 0.1, 0.1, 0.1, c);
        const arm = M.box(3.6, 0.15, 0.25, bone); arm.position.set(sx * 1.8, 0, 0); w.add(arm);
        const mem = M.box(3.6, 0.06, 2.2, '#6a3a3a'); mem.position.set(sx * 1.8, -0.05, -1.1); w.add(mem);
      }
      for (const [n, x, zz] of [['legFL', -0.55, 0.9], ['legFR', 0.55, 0.9], ['legBL', -0.55, -0.9], ['legBR', 0.55, -0.9]]) M.limb(n, g, x, -0.4, zz, 0.3, 0.8, 0.3, c);
      break;
    }
  }
  if (ghost && def.model !== 'quad') M.mats.forEach((m) => Object.assign(m, ghost));
  return { root: R, parts: P, mats: M.mats };
}
